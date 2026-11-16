import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import type { NextFunction, Request, Response } from 'express';
import type { SessionUser, UserRole } from '../../shared/types.js';

interface StoredUser extends SessionUser { passwordHash: string; }

const secret = process.env.JWT_SECRET ?? 'development-only-sirasense-secret-change-me';
const users = new Map<string, StoredUser>();
const demoHash = bcrypt.hashSync('Demo123!', 10);
users.set('admin@sirasense.test', { id: 'demo-admin', fullName: 'Demo Administrator', email: 'admin@sirasense.test', role: 'ADMINISTRATOR', passwordHash: demoHash });
users.set('citizen@sirasense.test', { id: 'demo-citizen', fullName: 'Demo Citizen', email: 'citizen@sirasense.test', role: 'CITIZEN', passwordHash: demoHash });

export const registerSchema = z.object({ fullName: z.string().trim().min(2).max(120), email: z.string().trim().email().transform((value) => value.toLowerCase()), password: z.string().min(8).max(128) });
export const loginSchema = z.object({ email: z.string().trim().email().transform((value) => value.toLowerCase()), password: z.string().min(1).max(128) });

export function registerUser(input: z.infer<typeof registerSchema>): SessionUser {
  if (users.has(input.email)) throw new Error('EMAIL_EXISTS');
  const user: StoredUser = { id: `user-${users.size + 1}`, fullName: input.fullName, email: input.email, role: 'CITIZEN', passwordHash: bcrypt.hashSync(input.password, 12) };
  users.set(user.email, user);
  return publicUser(user);
}

export function loginUser(input: z.infer<typeof loginSchema>): { user: SessionUser; token: string } | null {
  const user = users.get(input.email);
  if (!user || !bcrypt.compareSync(input.password, user.passwordHash)) return null;
  return { user: publicUser(user), token: jwt.sign({ sub: user.id, fullName: user.fullName, email: user.email, role: user.role }, secret, { expiresIn: '2h' }) };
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

function publicUser(user: StoredUser): SessionUser { return { id: user.id, fullName: user.fullName, email: user.email, role: user.role }; }
function isRole(value: unknown): value is UserRole { return value === 'CITIZEN' || value === 'ADMINISTRATOR' || value === 'SUPER_ADMIN'; }
