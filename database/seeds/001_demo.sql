INSERT INTO users (id, full_name, email, password_hash, role)
VALUES
  ('11111111-1111-4111-8111-111111111111', 'Demo Citizen', 'citizen@sirasense.test', '$2b$10$fn/Eff6oFsWXrn1jWPl8d.i40LKLw7j0Upm7pg4f9nvf7XBsDWVIi', 'CITIZEN'),
  ('22222222-2222-4222-8222-222222222222', 'Demo Administrator', 'admin@sirasense.test', '$2b$10$fn/Eff6oFsWXrn1jWPl8d.i40LKLw7j0Upm7pg4f9nvf7XBsDWVIi', 'ADMINISTRATOR')
ON CONFLICT (email) DO UPDATE SET
  full_name = EXCLUDED.full_name,
  password_hash = EXCLUDED.password_hash,
  role = EXCLUDED.role,
  is_active = true,
  updated_at = now();

INSERT INTO sensitive_facilities (name, facility_type, location, buffer_radius_meters)
VALUES
  ('Unity University', 'UNIVERSITY', ST_SetSRID(ST_MakePoint(38.7615, 9.0024), 4326)::geography, 250),
  ('Tikur Anbessa Specialized Hospital', 'HOSPITAL', ST_SetSRID(ST_MakePoint(38.7611, 9.0178), 4326)::geography, 250),
  ('Mexico Square Transit Hub', 'TRANSIT_HUB', ST_SetSRID(ST_MakePoint(38.7491, 9.0102), 4326)::geography, 200)
ON CONFLICT DO NOTHING;

INSERT INTO hazards (tracking_number, title, category, description, severity, severity_val, urgency_val, confirmations_count, proximity_score, priority_score, status, location, latitude, longitude, sub_city, woreda, landmark, report_count)
VALUES
  ('SIRA-2026-00001', 'Deep pothole beside the university gate', 'POTHOLE', 'A deep road depression is forcing cars and minibus passengers into the opposing lane.', 'HIGH', 75, 78, 9, 100, calculate_priority(75, 78, 9, 100), 'VERIFIED', ST_SetSRID(ST_MakePoint(38.7619, 9.0027), 4326)::geography, 9.0027, 38.7619, 'Yeka', '08', 'Unity University main gate', 4),
  ('SIRA-2026-00002', 'Flooding across the Mexico Square approach', 'FLOODED_ROAD', 'Standing water covers part of the right lane after rainfall and reduces visibility at night.', 'CRITICAL', 100, 92, 3, 100, calculate_priority(100, 92, 3, 100), 'UNDER_REVIEW', ST_SetSRID(ST_MakePoint(38.7496, 9.0105), 4326)::geography, 9.0105, 38.7496, 'Kirkos', '02', 'Mexico Square east approach', 2),
  ('SIRA-2026-00003', 'Loose manhole cover near the hospital entrance', 'OPEN_MANHOLE', 'The cover shifts when vehicles pass and leaves a dangerous opening near the pedestrian edge.', 'HIGH', 75, 70, 1, 100, calculate_priority(75, 70, 1, 100), 'PENDING', ST_SetSRID(ST_MakePoint(38.7618, 9.0171), 4326)::geography, 9.0171, 38.7618, 'Arada', '03', 'Hospital ambulance entrance', 1)
ON CONFLICT (tracking_number) DO NOTHING;
