import cors from 'cors';
import express, { type Request, type Response } from 'express';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';
import { z } from 'zod';
import type { CreateReportInput, DashboardStats, Hazard } from '../../shared/types.js';
import { databaseConfigured, query } from './db.js';
import { calculatePriority } from './priority.js';
import { loginSchema, registerSchema, loginUser, registerUser, requireAuth, requireRole, verifyToken } from './auth.js';
import { confirmHazard, createReport, findDuplicateCandidates, listHazards, listReportsForUser, updateHazardStatus, type HazardViewport } from './repository.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '../..');
const isProduction = process.env.NODE_ENV === 'production';

const categoryLabels: Record<string, string> = {
  POTHOLE: 'Pothole',
  FLOODED_ROAD: 'Flooded road',
  OPEN_MANHOLE: 'Open manhole',
  DAMAGED_SIDEWALK: 'Damaged sidewalk',
  MISSING_SIGN: 'Missing sign',
  UNSAFE_CROSSING: 'Unsafe crossing',
};

const mockHazards: Hazard[] = [
  {
    id: 'hazard-1', trackingNumber: 'SIRA-2026-00001', title: 'Deep pothole beside the university gate', category: 'POTHOLE',
    description: 'A deep road depression is forcing cars and minibus passengers into the opposing lane.', severity: 'HIGH', urgency: 78,
    confirmations: 9, proximityScore: 100, priorityScore: 77.92, status: 'VERIFIED', latitude: 9.0027, longitude: 38.7619,
    subCity: 'Yeka', woreda: '08', landmark: 'Unity University main gate', reportCount: 4, createdAt: '2026-11-12T08:30:00Z', updatedAt: '2026-11-15T05:10:00Z',
  },
  {
    id: 'hazard-2', trackingNumber: 'SIRA-2026-00002', title: 'Flooding across the Mexico Square approach', category: 'FLOODED_ROAD',
    description: 'Standing water covers part of the right lane after rainfall and reduces visibility at night.', severity: 'CRITICAL', urgency: 92,
    confirmations: 3, proximityScore: 100, priorityScore: 85.95, status: 'UNDER_REVIEW', latitude: 9.0105, longitude: 38.7496,
    subCity: 'Kirkos', woreda: '02', landmark: 'Mexico Square east approach', reportCount: 2, createdAt: '2026-11-14T18:15:00Z', updatedAt: '2026-11-15T06:05:00Z',
  },
  {
    id: 'hazard-3', trackingNumber: 'SIRA-2026-00003', title: 'Loose manhole cover near the hospital entrance', category: 'OPEN_MANHOLE',
    description: 'The cover shifts when vehicles pass and leaves a dangerous opening near the pedestrian edge.', severity: 'HIGH', urgency: 70,
    confirmations: 1, proximityScore: 100, priorityScore: 74.76, status: 'PENDING', latitude: 9.0171, longitude: 38.7618,
    subCity: 'Arada', woreda: '03', landmark: 'Hospital ambulance entrance', reportCount: 1, createdAt: '2026-11-15T04:20:00Z', updatedAt: '2026-11-15T04:20:00Z',
  },
];
let demoHazards = [...mockHazards];
const demoConfirmations = new Map<string, Set<string>>();
const reportOwnerIds = new Map<string, Set<string>>();

const reportSchema = z.object({
  category: z.enum(['POTHOLE', 'FLOODED_ROAD', 'OPEN_MANHOLE', 'DAMAGED_SIDEWALK', 'MISSING_SIGN', 'UNSAFE_CROSSING']),
  title: z.string().trim().min(5).max(160),
  description: z.string().trim().min(15).max(2000),
  severity: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']),
  urgency: z.coerce.number().int().min(0).max(100),
  latitude: z.coerce.number().min(8.8).max(9.15),
  longitude: z.coerce.number().min(38.65).max(38.9),
  subCity: z.string().trim().min(2).max(80),
  landmark: z.string().trim().max(160).default(''),
});

const app = express();
app.use(cors());
app.use(express.json());

app.get('/api/health', async (_req: Request, res: Response) => {
  if (databaseConfigured) {
    try {
      await query('SELECT 1 FROM system_settings LIMIT 1');
      return res.json({ ok: true, service: 'sirasense-api', persistence: 'postgresql-postgis' });
    } catch {
      return res.status(503).json({ ok: false, service: 'sirasense-api', persistence: 'postgresql-postgis', message: 'Database migration or connection is not ready.' });
    }
  }
  return res.json({ ok: true, service: 'sirasense-api', persistence: 'mock-development-data' });
});

app.post('/api/auth/register', async (req: Request, res: Response) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: 'Enter a valid name, email, and password of at least eight characters.', issues: parsed.error.flatten() });
  try {
    return res.status(201).json({ user: await registerUser(parsed.data) });
  } catch (error) {
    if (error instanceof Error && error.message === 'EMAIL_EXISTS') return res.status(409).json({ message: 'An account with that email already exists.' });
    if (error instanceof Error && error.message === 'DATABASE_UNAVAILABLE') return res.status(503).json({ message: 'The account service is temporarily unavailable.' });
    return res.status(500).json({ message: 'Could not create the account.' });
  }
});

app.post('/api/auth/login', async (req: Request, res: Response) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: 'Enter a valid email and password.' });
  try {
    const result = await loginUser(parsed.data);
    if (!result) return res.status(401).json({ message: 'Email or password is incorrect.' });
    return res.json(result);
  } catch (error) {
    if (error instanceof Error && error.message === 'DATABASE_UNAVAILABLE') return res.status(503).json({ message: 'The account service is temporarily unavailable.' });
    return res.status(500).json({ message: 'Could not complete the sign-in request.' });
  }
});

app.get('/api/auth/me', requireAuth, (req: Request, res: Response) => {
  return res.json({ user: (req as Request & { user: unknown }).user });
});

app.get('/api/stats', async (_req: Request, res: Response<DashboardStats>) => {
  const current = await loadHazards();
  res.json({
    activeHazards: current.filter((hazard) => !['RESOLVED', 'REJECTED'].includes(hazard.status)).length,
    awaitingReview: current.filter((hazard) => ['PENDING', 'UNDER_REVIEW'].includes(hazard.status)).length,
    criticalHazards: current.filter((hazard) => hazard.priorityScore >= 80).length,
    resolvedThisMonth: 12,
  });
});

app.get('/api/hazards', async (req: Request, res: Response<Hazard[]>) => {
  const current = await loadHazards(parseViewport(req));
  res.json([...current].sort((a, b) => b.priorityScore - a.priorityScore));
});

app.get('/api/hazards/:id', async (req: Request, res: Response) => {
  const current = await loadHazards();
  const hazard = current.find((item) => item.id === req.params.id);
  if (!hazard) return res.status(404).json({ message: 'Hazard not found' });
  return res.json(hazard);
});

app.get('/api/hazards/:id/duplicate-candidates', async (req: Request, res: Response) => {
  if (databaseConfigured) {
    try { return res.json({ radiusMeters: 500, candidates: await findDuplicateCandidates(String(req.params.id)) }); }
    catch { return res.status(503).json({ message: 'The duplicate review service is temporarily unavailable.' }); }
  }
  const current = await loadHazards();
  const source = current.find((item) => item.id === req.params.id);
  if (!source) return res.status(404).json({ message: 'Hazard not found' });
  const candidates = current
    .filter((item) => item.id !== source.id && item.category === source.category)
    .map((item) => ({ hazard: item, distanceMeters: Math.round(distanceMeters(source.latitude, source.longitude, item.latitude, item.longitude)) }))
    .filter((item) => item.distanceMeters <= 500)
    .sort((a, b) => a.distanceMeters - b.distanceMeters);
  return res.json({ radiusMeters: 500, candidates });
});

app.get('/api/reports/mine', requireAuth, async (req: Request, res: Response) => {
  const user = (req as Request & { user: { id: string } }).user;
  if (databaseConfigured) {
    try { return res.json(await listReportsForUser(user.id)); }
    catch { return res.status(503).json({ message: 'The report service is temporarily unavailable.' }); }
  }
  const ownedIds = reportOwnerIds.get(user.id) ?? new Set<string>();
  return res.json(demoHazards.filter((hazard) => ownedIds.has(hazard.id)));
});

app.post('/api/hazards/:id/confirm', requireAuth, async (req: Request, res: Response) => {
  if (databaseConfigured) {
    const user = (req as Request & { user: { id: string } }).user;
    try { return res.json({ message: 'Confirmation recorded.', hazard: await confirmHazard(String(req.params.id), user.id) }); }
    catch (error) {
      if (error instanceof Error && error.message === 'ALREADY_CONFIRMED') return res.status(409).json({ message: 'You have already confirmed this hazard.' });
      if (error instanceof Error && error.message === 'HAZARD_NOT_FOUND') return res.status(404).json({ message: 'Hazard not found' });
      return res.status(503).json({ message: 'The confirmation service is temporarily unavailable.' });
    }
  }
  const hazard = demoHazards.find((item) => item.id === req.params.id);
  const user = (req as Request & { user: { id: string } }).user;
  if (!hazard) return res.status(404).json({ message: 'Hazard not found' });
  const users = demoConfirmations.get(hazard.id) ?? new Set<string>();
  if (users.has(user.id)) return res.status(409).json({ message: 'You have already confirmed this hazard.', hazard });
  users.add(user.id);
  demoConfirmations.set(hazard.id, users);
  hazard.confirmations += 1;
  hazard.priorityScore = calculatePriority({ severity: hazard.severity, urgency: hazard.urgency, confirmations: hazard.confirmations, proximityScore: hazard.proximityScore });
  hazard.updatedAt = new Date().toISOString();
  return res.json({ message: 'Confirmation recorded.', hazard });
});

app.patch('/api/hazards/:id/status', requireAuth, requireRole('ADMINISTRATOR', 'SUPER_ADMIN'), (req: Request, res: Response) => {
  const statusSchema = z.object({ status: z.enum(['PENDING', 'UNDER_REVIEW', 'VERIFIED', 'IN_PROGRESS', 'RESOLVED', 'REJECTED']), reason: z.string().trim().min(3).max(500) });
  const parsed = statusSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: 'A valid status and review reason are required.' });
  if (databaseConfigured) {
    const user = (req as Request & { user: { id: string } }).user;
    return updateHazardStatus(String(req.params.id), parsed.data.status, parsed.data.reason, user.id)
      .then(({ hazard, previousStatus }) => res.json({ message: `Status changed from ${previousStatus} to ${hazard.status}.`, hazard, history: { previousStatus, newStatus: hazard.status, reason: parsed.data.reason } }))
      .catch((error: unknown) => {
        if (error instanceof Error && error.message === 'HAZARD_NOT_FOUND') return res.status(404).json({ message: 'Hazard not found' });
        return res.status(503).json({ message: 'The review service is temporarily unavailable.' });
      });
  }
  const hazard = demoHazards.find((item) => item.id === req.params.id);
  if (!hazard) return res.status(404).json({ message: 'Hazard not found' });
  const previousStatus = hazard.status;
  hazard.status = parsed.data.status;
  hazard.updatedAt = new Date().toISOString();
  return res.json({ message: `Status changed from ${previousStatus} to ${hazard.status}.`, hazard, history: { previousStatus, newStatus: hazard.status, reason: parsed.data.reason } });
});

app.post('/api/reports', async (req: Request, res: Response) => {
  const parsed = reportSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: 'Please correct the highlighted fields.', issues: parsed.error.flatten() });

  const input: CreateReportInput = parsed.data;
  if (databaseConfigured) {
    const token = req.header('authorization')?.startsWith('Bearer ') ? req.header('authorization')!.slice(7) : '';
    const user = token ? verifyToken(token) : null;
    if (!user) return res.status(401).json({ message: 'Sign in before submitting a report.' });
    try { return res.status(201).json({ message: 'Report received for review.', hazard: await createReport(input, user.id) }); }
    catch { return res.status(503).json({ message: 'The report service is temporarily unavailable.' }); }
  }
  const id = `hazard-${demoHazards.length + 1}`;
  const nextNumber = String(demoHazards.length + 1).padStart(5, '0');
  const created: Hazard = {
    id,
    trackingNumber: `SIRA-2026-${nextNumber}`,
    title: input.title,
    category: input.category,
    description: input.description,
    severity: input.severity,
    urgency: input.urgency,
    confirmations: 0,
    proximityScore: 50,
    priorityScore: calculatePriority({ severity: input.severity, urgency: input.urgency, confirmations: 0, proximityScore: 50 }),
    status: 'PENDING',
    latitude: input.latitude,
    longitude: input.longitude,
    subCity: input.subCity,
    woreda: 'To be verified',
    landmark: input.landmark,
    reportCount: 1,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  demoHazards = [created, ...demoHazards];
  const token = req.header('authorization')?.startsWith('Bearer ') ? req.header('authorization')!.slice(7) : '';
  const user = token ? verifyToken(token) : null;
  if (user) {
    const ownedIds = reportOwnerIds.get(user.id) ?? new Set<string>();
    ownedIds.add(created.id);
    reportOwnerIds.set(user.id, ownedIds);
  }
  return res.status(201).json({ message: 'Report received for review.', hazard: created });
});

app.get('/api/meta/categories', (_req: Request, res: Response) => {
  res.json(Object.entries(categoryLabels).map(([value, label]) => ({ value, label })));
});

async function loadHazards(viewport?: HazardViewport): Promise<Hazard[]> {
  if (!databaseConfigured) return demoHazards;
  try {
    return await listHazards(viewport);
  } catch (error) {
    console.warn('PostgreSQL read failed; using synthetic development data:', error instanceof Error ? error.message : error);
    return demoHazards;
  }
}

function parseViewport(req: Request): HazardViewport | undefined {
  const values = ['minLat', 'minLng', 'maxLat', 'maxLng'].map((key) => {
    const raw = req.query[key];
    return typeof raw === 'string' ? Number(raw) : NaN;
  });
  if (values.some((value) => !Number.isFinite(value))) return undefined;
  const [minLatitude, minLongitude, maxLatitude, maxLongitude] = values;
  if (minLatitude >= maxLatitude || minLongitude >= maxLongitude) return undefined;
  return { minLatitude, minLongitude, maxLatitude, maxLongitude };
}

function distanceMeters(latitudeA: number, longitudeA: number, latitudeB: number, longitudeB: number) {
  const radius = 6371000;
  const radians = (degrees: number) => degrees * Math.PI / 180;
  const dLat = radians(latitudeB - latitudeA);
  const dLon = radians(longitudeB - longitudeA);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(radians(latitudeA)) * Math.cos(radians(latitudeB)) * Math.sin(dLon / 2) ** 2;
  return radius * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

async function start() {
  if (!isProduction) {
    const vite = await createViteServer({ root: path.join(projectRoot, 'client'), publicDir: path.join(projectRoot, 'public'), server: { middlewareMode: true, hmr: false }, appType: 'spa' });
    const clientTemplate = await readFile(path.join(projectRoot, 'client/index.html'), 'utf8');
    app.use(async (req, res, next) => {
      const requestPath = req.path;
      const isSpaPage = req.method === 'GET' && !requestPath.startsWith('/api/') && !requestPath.startsWith('/@') && !path.extname(requestPath);
      if (!isSpaPage) return next();
      try {
        const html = (await vite.transformIndexHtml(req.originalUrl, clientTemplate)).replace(/<script\b[^>]*src=["']\/@vite\/client["'][^>]*><\/script>\s*/g, '');
        res.status(200).type('html').send(html);
      } catch (error) {
        vite.ssrFixStacktrace(error as Error);
        next(error);
      }
    });
    app.get('/@vite/client', (_req, res) => res.status(200).type('js').send(`
      const noop = () => {};
      const styles = new Map();
      export function createHotContext() {
        return { accept: noop, dispose: noop, decline: noop, invalidate: noop, prune: noop, on: noop };
      }
      export const ErrorOverlay = class {};
      export const injectQuery = (url) => url;
      export function updateStyle(id, content) {
        let style = styles.get(id);
        if (!style) {
          style = document.createElement('style');
          style.setAttribute('data-vite-dev-id', id);
          document.head.appendChild(style);
          styles.set(id, style);
        }
        style.textContent = content;
      }
      export function removeStyle(id) {
        styles.get(id)?.remove();
        styles.delete(id);
      }
    `));
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.join(projectRoot, 'dist/client')));
    app.get(/.*/, (_req, res) => res.sendFile(path.join(projectRoot, 'dist/client/index.html')));
  }

  const port = Number(process.env.PORT ?? 3000);
  app.listen(port, '0.0.0.0', () => console.log(`SiraSense listening on http://0.0.0.0:${port}`));
}

start().catch((error) => { console.error(error); process.exit(1); });
