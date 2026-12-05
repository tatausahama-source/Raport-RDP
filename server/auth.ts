import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type Database from 'better-sqlite3';

const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string | null | undefined): boolean {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  try {
    const keyBuf = Buffer.from(keyHex, 'hex');
    const derivedBuf = crypto.scryptSync(password, salt, 64);
    if (keyBuf.length !== derivedBuf.length) return false;
    return crypto.timingSafeEqual(keyBuf, derivedBuf);
  } catch {
    return false;
  }
}

export interface SessionPayload {
  sessionId: string;
  userId: number;
  username: string;
  roleName: string;
  exp: number;
}

export function signSessionToken(payload: SessionPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string): SessionPayload | null {
  if (!token || !token.includes('.')) return null;
  const [encoded, sig] = token.split('.');
  if (!encoded || !sig) return null;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  try {
    const sigBuf = Buffer.from(sig);
    const expectedBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
      return null;
    }
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
    if (!payload || typeof payload.userId !== 'number' || Date.now() > payload.exp) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

export interface AuthenticatedUser {
  id: number;
  username: string;
  email: string | null;
  full_name: string;
  role_id: number;
  role_name: string;
  teacher_id: number | null;
  student_id: number | null;
  permissions: string[];
  sessionId: string;
}

export interface AuthedRequest extends Request {
  user?: AuthenticatedUser;
}

export function createAuthMiddleware(db: Database.Database) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Sesi tidak valid atau belum login. Silakan login terlebih dahulu.' });
      return;
    }
    const token = authHeader.slice(7).trim();
    const payload = verifySessionToken(token);
    if (!payload) {
      res.status(401).json({ error: 'Token sesi kedaluwarsa atau tidak sah.' });
      return;
    }

    const sessionRow = db
      .prepare('SELECT id, user_id, expires_at FROM user_sessions WHERE id = ? AND revoked = 0')
      .get(payload.sessionId) as { id: string; user_id: number; expires_at: number } | undefined;

    if (!sessionRow || sessionRow.expires_at < Date.now()) {
      res.status(401).json({ error: 'Sesi Anda telah berakhir. Silakan login kembali.' });
      return;
    }

    const userRow = db
      .prepare(
        `SELECT u.id, u.username, u.email, u.full_name, u.role_id, u.teacher_id, u.student_id, u.is_active,
                r.name as role_name
         FROM users u
         JOIN roles r ON r.id = u.role_id
         WHERE u.id = ?`
      )
      .get(payload.userId) as
      | {
          id: number;
          username: string;
          email: string | null;
          full_name: string;
          role_id: number;
          teacher_id: number | null;
          student_id: number | null;
          is_active: number;
          role_name: string;
        }
      | undefined;

    if (!userRow || userRow.is_active !== 1) {
      res.status(403).json({ error: 'Akun tidak aktif atau tidak ditemukan.' });
      return;
    }

    const perms = db
      .prepare(
        `SELECT p.code FROM permissions p
         JOIN role_permissions rp ON rp.permission_id = p.id
         WHERE rp.role_id = ?`
      )
      .all(userRow.role_id) as { code: string }[];

    req.user = {
      id: userRow.id,
      username: userRow.username,
      email: userRow.email,
      full_name: userRow.full_name,
      role_id: userRow.role_id,
      role_name: userRow.role_name,
      teacher_id: userRow.teacher_id,
      student_id: userRow.student_id,
      permissions: perms.map((p) => p.code),
      sessionId: payload.sessionId,
    };

    next();
  };
}

export function requireRoles(...allowedRoles: string[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Tidak terautentikasi.' });
      return;
    }
    if (req.user.role_name === 'Super Admin' || allowedRoles.includes(req.user.role_name)) {
      next();
      return;
    }
    res.status(403).json({ error: `Akses ditolak. Peran '${req.user.role_name}' tidak memiliki kewenangan untuk aksi ini.` });
  };
}

export function logAudit(
  db: Database.Database,
  user: { id?: number | null; username?: string | null } | undefined,
  action: string,
  moduleName: string,
  detail: string,
  ipAddress?: string
): void {
  try {
    db.prepare(
      `INSERT INTO audit_logs (user_id, username, action, module, detail, ip_address, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(
      user?.id ?? null,
      user?.username ?? 'system',
      action,
      moduleName,
      detail,
      ipAddress ?? '127.0.0.1',
      new Date().toISOString()
    );
  } catch {
    // Audit logging should not break primary flow
  }
}
