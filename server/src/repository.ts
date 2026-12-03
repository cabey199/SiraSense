import type pg from 'pg';
import type { CreateReportInput, Hazard, HazardStatus, Severity } from '../../shared/types.js';
import { query, withTransaction } from './db.js';
import { severityValues } from './priority.js';

const hazardSelect = `
  SELECT h.id::text AS id, h.tracking_number, h.title, h.category, h.description, h.severity,
    h.urgency_val, h.confirmations_count, h.proximity_score, h.priority_score, h.status,
    ST_Y(h.location::geometry) AS latitude, ST_X(h.location::geometry) AS longitude,
    h.sub_city, h.woreda, h.landmark, h.report_count, h.created_at, h.updated_at
  FROM hazards h
`;

type HazardRow = {
  id: string;
  tracking_number: string;
  title: string;
  category: Hazard['category'];
  description: string;
  severity: Severity;
  urgency_val: number;
  confirmations_count: number;
  proximity_score: number;
  priority_score: number | string;
  status: HazardStatus;
  latitude: number;
  longitude: number;
  sub_city: string;
  woreda: string | null;
  landmark: string | null;
  report_count: number;
  created_at: Date | string;
  updated_at: Date | string;
};

export type HazardViewport = { minLatitude: number; minLongitude: number; maxLatitude: number; maxLongitude: number };

function toHazard(row: HazardRow): Hazard {
  return {
    id: row.id,
    trackingNumber: row.tracking_number,
    title: row.title,
    category: row.category,
    description: row.description,
    severity: row.severity,
    urgency: Number(row.urgency_val),
    confirmations: Number(row.confirmations_count),
    proximityScore: Number(row.proximity_score),
    priorityScore: Number(row.priority_score),
    status: row.status,
    latitude: Number(row.latitude),
    longitude: Number(row.longitude),
    subCity: row.sub_city,
    woreda: row.woreda ?? '',
    landmark: row.landmark ?? '',
    reportCount: Number(row.report_count),
    createdAt: new Date(row.created_at).toISOString(),
    updatedAt: new Date(row.updated_at).toISOString(),
  };
}

export async function listHazards(viewport?: HazardViewport): Promise<Hazard[]> {
  const values: unknown[] = [];
  const viewportClause = viewport
    ? ` AND ST_Intersects(h.location::geometry, ST_MakeEnvelope($1, $2, $3, $4, 4326))`
    : '';
  if (viewport) values.push(viewport.minLongitude, viewport.minLatitude, viewport.maxLongitude, viewport.maxLatitude);
  const result = await query<HazardRow>(`${hazardSelect} WHERE h.status <> 'REJECTED'${viewportClause} ORDER BY h.priority_score DESC, h.updated_at DESC`, values);
  return result.rows.map(toHazard);
}

export async function getHazard(id: string): Promise<Hazard | null> {
  const result = await query<HazardRow>(`${hazardSelect} WHERE h.id = $1::uuid`, [id]);
  return result.rows[0] ? toHazard(result.rows[0]) : null;
}

export async function listReportsForUser(userId: string): Promise<Hazard[]> {
  const result = await query<HazardRow>(`${hazardSelect}
    INNER JOIN reports r ON r.hazard_id = h.id
    WHERE r.reported_by = $1::uuid AND h.status <> 'REJECTED'
    ORDER BY h.updated_at DESC`, [userId]);
  const seen = new Set<string>();
  return result.rows.filter((row) => !seen.has(row.id) && seen.add(row.id)).map(toHazard);
}

export async function createReport(input: CreateReportInput, userId: string): Promise<Hazard> {
  return withTransaction(async (client) => {
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['sirasense-tracking-number']);
    const nextNumber = await client.query<{ next_number: number }>(`
      SELECT COALESCE(MAX((substring(tracking_number FROM '[0-9]+$'))::integer), 0) + 1 AS next_number
      FROM hazards`);
    const severityValue = severityValues[input.severity];
    const hazard = await client.query<HazardRow>(`
      WITH facility_proximity AS (
        SELECT CASE WHEN EXISTS (
          SELECT 1 FROM sensitive_facilities sf
          WHERE ST_DWithin(sf.location, ST_SetSRID(ST_MakePoint($2, $1), 4326)::geography, sf.buffer_radius_meters)
        ) THEN 100 ELSE 50 END AS proximity
      )
      INSERT INTO hazards (
        tracking_number, title, category, description, severity, severity_val, urgency_val,
        confirmations_count, proximity_score, priority_score, status, location, latitude, longitude,
        sub_city, woreda, landmark, report_count
      )
      SELECT format('SIRA-%s-%s', EXTRACT(YEAR FROM CURRENT_DATE)::integer, lpad($3::text, 5, '0')),
        $4, $5, $6, $7, $8, $9, 0, facility_proximity.proximity,
        calculate_priority($8, $9, 0, facility_proximity.proximity), 'PENDING',
        ST_SetSRID(ST_MakePoint($2, $1), 4326)::geography, $1, $2, $10, 'To be verified', $11, 1
      FROM facility_proximity
      RETURNING id::text AS id, tracking_number, title, category, description, severity,
        urgency_val, confirmations_count, proximity_score, priority_score, status,
        ST_Y(location::geometry) AS latitude, ST_X(location::geometry) AS longitude,
        sub_city, woreda, landmark, report_count, created_at, updated_at`,
      [input.latitude, input.longitude, nextNumber.rows[0].next_number, input.title, input.category, input.description, input.severity, severityValue, input.urgency, input.subCity, input.landmark]);
    const created = hazard.rows[0];
    if (!created) throw new Error('REPORT_CREATE_FAILED');
    await client.query(`
      INSERT INTO reports (
        hazard_id, reported_by, title, description, category, severity, urgency_val,
        submitted_location, latitude, longitude, verification_status
      ) VALUES ($1::uuid, $2::uuid, $3, $4, $5, $6, $7,
        ST_SetSRID(ST_MakePoint($9, $8), 4326)::geography, $8, $9, 'PENDING')`,
      [created.id, userId, input.title, input.description, input.category, input.severity, input.urgency, input.latitude, input.longitude]);
    return toHazard(created);
  });
}

export async function confirmHazard(hazardId: string, userId: string): Promise<Hazard> {
  return withTransaction(async (client) => {
    const exists = await client.query('SELECT 1 FROM hazards WHERE id = $1::uuid', [hazardId]);
    if (!exists.rowCount) throw new Error('HAZARD_NOT_FOUND');
    const confirmation = await client.query<{ hazard_id: string }>(`
      INSERT INTO report_confirmations (hazard_id, user_id)
      VALUES ($1::uuid, $2::uuid)
      ON CONFLICT (hazard_id, user_id) DO NOTHING
      RETURNING hazard_id::text`, [hazardId, userId]);
    if (!confirmation.rowCount) throw new Error('ALREADY_CONFIRMED');
    await client.query(`
      UPDATE hazards
      SET confirmations_count = confirmations_count + 1,
          priority_score = calculate_priority(severity_val, urgency_val, confirmations_count + 1, proximity_score),
          updated_at = now()
      WHERE id = $1::uuid`, [hazardId]);
    const after = await client.query<HazardRow>(`${hazardSelect} WHERE h.id = $1::uuid`, [hazardId]);
    if (!after.rows[0]) throw new Error('HAZARD_NOT_FOUND');
    return toHazard(after.rows[0]);
  });
}

export async function updateHazardStatus(hazardId: string, status: HazardStatus, reason: string, userId: string): Promise<{ hazard: Hazard; previousStatus: HazardStatus }> {
  return withTransaction(async (client) => {
    const current = await client.query<{ status: HazardStatus }>('SELECT status FROM hazards WHERE id = $1::uuid FOR UPDATE', [hazardId]);
    if (!current.rows[0]) throw new Error('HAZARD_NOT_FOUND');
    const previousStatus = current.rows[0].status;
    const updated = await client.query<HazardRow>(`${hazardSelect}
      WHERE h.id = $1::uuid`, [hazardId]);
    await client.query('UPDATE hazards SET status = $2, updated_at = now() WHERE id = $1::uuid', [hazardId, status]);
    await client.query(`
      INSERT INTO report_status_history (hazard_id, previous_status, new_status, changed_by, reason)
      VALUES ($1::uuid, $2, $3, $4::uuid, $5)`, [hazardId, previousStatus, status, userId, reason]);
    await client.query(`
      INSERT INTO admin_activity_logs (actor_id, action, target_type, target_id, details)
      VALUES ($1::uuid, 'STATUS_UPDATE', 'HAZARD', $2::uuid, jsonb_build_object('previousStatus', $3, 'newStatus', $4, 'reason', $5))`, [userId, hazardId, previousStatus, status, reason]);
    await client.query(`
      INSERT INTO notifications (user_id, hazard_id, message)
      SELECT DISTINCT r.reported_by, $1::uuid, $2
      FROM reports r WHERE r.hazard_id = $1::uuid`, [hazardId, `Your SiraSense report status changed to ${status}.`]);
    const after = await client.query<HazardRow>(`${hazardSelect} WHERE h.id = $1::uuid`, [hazardId]);
    if (!updated.rows[0] || !after.rows[0]) throw new Error('HAZARD_NOT_FOUND');
    return { hazard: toHazard(after.rows[0]), previousStatus };
  });
}

export async function findDuplicateCandidates(hazardId: string): Promise<{ hazard: Hazard; distanceMeters: number }[]> {
  const result = await query<HazardRow & { distance_meters: number }>(`
    SELECT h.id::text AS id, h.tracking_number, h.title, h.category, h.description, h.severity,
      h.urgency_val, h.confirmations_count, h.proximity_score, h.priority_score, h.status,
      ST_Y(h.location::geometry) AS latitude, ST_X(h.location::geometry) AS longitude,
      h.sub_city, h.woreda, h.landmark, h.report_count, h.created_at, h.updated_at,
      ST_Distance(h.location, source.location) AS distance_meters
    FROM hazards h
    INNER JOIN hazards source ON source.id = $1::uuid
    WHERE h.id <> source.id
      AND h.category = source.category
      AND ST_DWithin(h.location, source.location, 500)
      AND h.status <> 'REJECTED'
    ORDER BY ST_Distance(h.location, source.location)`, [hazardId]);
  return result.rows.map((row) => ({ hazard: toHazard(row), distanceMeters: Math.round(Number(row.distance_meters)) }));
}
