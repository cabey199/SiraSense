import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import type { NextFunction, Request, Response } from 'express';
import type { SessionUser, UserRole } from '../../shared/types.js';
import { databaseConfigured, query } from './db.js';

interface StoredUser extends SessionUser { passwordHash: string; }
type UserRow = { id: string; full_name: string; email: string; password_hash: string; role: UserRole; is_active: boolean };

const secret = process.env.JWT_SECRET ?? 'development-only-sirasense-secret-change-me';
const users = new Map<string, StoredUser>();
const demoHash = bcrypt.hashSync('Demo123!', 10);
users.set('admin@sirasense.test', { id: 'demo-admin', fullName: 'Demo Administrator', email: 'admin@sirasense.test', role: 'ADMINISTRATOR', passwordHash: demoHash });
users.set('citizen@sirasense.test', { id: 'demo-citizen', fullName: 'Demo Citizen', email: 'citizen@sirasense.test', role: 'CITIZEN', passwordHash: demoHash });

export const registerSchema = z.object({ fullName: z.string().trim().min(2).max(120), email: z.string().trim().email().transform((value) => value.toLowerCase()), password: z.string().min(8).max(128) });
export const loginSchema = z.object({ email: z.string().trim().email().transform((value) => value.toLowerCase()), password: z.string().min(1).max(128) });

export async function registerUser(input: z.infer<typeof registerSchema>): Promise<SessionUser> {
  if (databaseConfigured) {
    try {
      const result = await query<UserRow>(`
        INSERT INTO users (full_name, email, password_hash, role)
        VALUES ($1, $2, $3, 'CITIZEN')
        RETURNING id::text, full_name, email, password_hash, role, is_active`,
      [input.fullName, input.email, bcrypt.hashSync(input.password, 12)]);
      const user = result.rows[0];
      if (!user) throw new Error('USER_CREATE_FAILED');
      return publicUser(user);
    } catch (error) {
      if (isUniqueViolation(error)) throw new Error('EMAIL_EXISTS');
      throw new Error('DATABASE_UNAVAILABLE');
    }
  }
  if (users.has(input.email)) throw new Error('EMAIL_EXISTS');
  const user: StoredUser = { id: `user-${users.size + 1}`, fullName: input.fullName, email: input.email, role: 'CITIZEN', passwordHash: bcrypt.hashSync(input.password, 12) };
  users.set(user.email, user);
  return publicUser(user);
}

export async function loginUser(input: z.infer<typeof loginSchema>): Promise<{ user: SessionUser; token: string } | null> {
  let user: StoredUser | UserRow | undefined;
  if (databaseConfigured) {
    try {
      const result = await query<UserRow>('SELECT id::text, full_name, email, password_hash, role, is_active FROM users WHERE email = $1 LIMIT 1', [input.email]);
      user = result.rows[0];
    } catch {
      throw new Error('DATABASE_UNAVAILABLE');
    }
  } else {
    user = users.get(input.email);
  }
  if (!user) return null;
  const active = 'is_active' in user ? user.is_active : true;
  const passwordHash = 'password_hash' in user ? user.password_hash : user.passwordHash;
  if (!active || !bcrypt.compareSync(input.password, passwordHash)) return null;
  const sessionUser = publicUser(user);
  return { user: sessionUser, token: jwt.sign({ sub: sessionUser.id, fullName: sessionUser.fullName, email: sessionUser.email, role: sessionUser.role }, secret, { expiresIn: '2h' }) };
}

export function verifyToken(token: string): SessionUser | null {
  try {
    const payload = jwt.verify(token, secret) as jwt.JwtPayload;
    if (!payload.sub || typeof payload.email !== 'string' || typeof payload.fullName !== 'string' || !isRole(payload.role)) return null;
    return { id: payload.sub, fullName: payload.fullName, email: payload.email, role: payload.role };
  } catch { return null; }
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const header = req.header('authorization');
  const token = header?.startsWith('Bearer ') ? header.slice(7) : '';
  const user = token ? verifyToken(token) : null;
  if (!user) return res.status(401).json({ message: 'Authentication required.' });
  (req as Request & { user: SessionUser }).user = user;
  return next();
}

export function requireRole(...roles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    const user = (req as Request & { user?: SessionUser }).user;
    if (!user || !roles.includes(user.role)) return res.status(403).json({ message: 'You do not have permission for this action.' });
    return next();
  };
}

function publicUser(user: StoredUser | UserRow): SessionUser {
  return { id: user.id, fullName: 'fullName' in user ? user.fullName : user.full_name, email: user.email, role: user.role };
}
function isRole(value: unknown): value is UserRole { return value === 'CITIZEN' || value === 'ADMINISTRATOR' || value === 'SUPER_ADMIN'; }
function isUniqueViolation(error: unknown): boolean { return Boolean(error && typeof error === 'object' && 'code' in error && (error as { code?: string }).code === '23505'); }
