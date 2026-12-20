import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { eq } from 'drizzle-orm';
import { getAdminAuth } from '../lib/firebase-admin.ts';
import firebaseConfig from '../../firebase-applet-config.json';
import { db } from '../db/index.ts';
import { admins, commercialSettings, users } from '../db/schema.ts';

function deriveFallbackSigningSecret(adminPasswordHash: string): string {
  return crypto
    .createHmac('sha256', `${firebaseConfig.projectId}:${firebaseConfig.appId}`)
    .update(`lumina-admin-session-v1:${adminPasswordHash}`)
    .digest('hex');
}

function getConfiguredEnvSecret(): string | null {
  const configured = process.env['ADMIN_AUTH_SECRET']?.trim();
  return configured && configured.length > 0 ? configured : null;
}

export interface AdminPrincipal {
  type: 'firebase' | 'passcode';
  email: string;
  uid?: string;
}

export interface AuthRequest extends Request {
  admin?: AdminPrincipal;
}

export function hashPasswordScrypt(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPasswordScrypt(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(derived, expectedBuf);
}

export function verifyConfiguredAdminSecret(candidate: string): boolean {
  const secret = getConfiguredEnvSecret();
  if (!secret) return false;
  const a = Buffer.from(candidate);
  const b = Buffer.from(secret);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function signAdminSessionToken(
  email: string,
  adminPasswordHash?: string | null
): string {
  const envSecret = getConfiguredEnvSecret();
  const signingKey = envSecret
    ? envSecret
    : adminPasswordHash
      ? deriveFallbackSigningSecret(adminPasswordHash)
      : deriveFallbackSigningSecret('unclaimed-fallback');

  const exp = Date.now() + 8 * 60 * 60 * 1000; // 8 hours
  const payload = Buffer.from(JSON.stringify({ email, exp })).toString(
    'base64url'
  );
  const sig = crypto
    .createHmac('sha256', signingKey)
    .update(payload)
    .digest('base64url');
  return `adm.${payload}.${sig}`;
}

export async function verifyAdminSessionToken(
  token: string
): Promise<{ email: string } | null> {
  if (!token.startsWith('adm.')) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [, payload, sig] = parts;

  let signingKey = getConfiguredEnvSecret();
  if (!signingKey) {
    const rows = await db
      .select({ adminPasswordHash: commercialSettings.adminPasswordHash })
      .from(commercialSettings)
      .limit(1);
    const hash = rows[0]?.adminPasswordHash;
    if (!hash) return null;
    signingKey = deriveFallbackSigningSecret(hash);
  }

  const expectedSig = crypto
    .createHmac('sha256', signingKey)
    .update(payload)
    .digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }
  try {
    const parsed = JSON.parse(
      Buffer.from(payload, 'base64url').toString('utf8')
    ) as { email?: string; exp?: number };
    if (!parsed.email || !parsed.exp || Date.now() > parsed.exp) {
      return null;
    }
    return { email: parsed.email };
  } catch {
    return null;
  }
}

export async function getAdminAuthStatus(): Promise<{
  hasEnvSecret: boolean;
  adminClaimed: boolean;
}> {
  const hasEnvSecret = Boolean(getConfiguredEnvSecret());
  const rows = await db
    .select({
      adminClaimed: commercialSettings.adminClaimed,
      adminPasswordHash: commercialSettings.adminPasswordHash,
    })
    .from(commercialSettings)
    .limit(1);
  const row = rows[0];
  return {
    hasEnvSecret,
    adminClaimed: Boolean(row?.adminClaimed && row?.adminPasswordHash),
  };
}

export const requireAdmin = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Se requiere autenticación administrativa.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Token de acceso vacío.' });
    return;
  }

  // 1. Check server-signed admin session token (from ADMIN_AUTH_SECRET or claimed admin password)
  try {
    const localSession = await verifyAdminSessionToken(token);
    if (localSession) {
      req.admin = { type: 'passcode', email: localSession.email };
      next();
      return;
    }
  } catch (err) {
    console.error('Local admin session check failed:', err);
  }

  // 2. Otherwise verify Firebase ID Token and validate admin role in PostgreSQL
  try {
    const adminAuth = await getAdminAuth();
    const decoded = await adminAuth.verifyIdToken(token);
    const email = (decoded.email ?? '').toLowerCase();
    if (!email) {
      res.status(403).json({ error: 'La cuenta no tiene correo verificado.' });
      return;
    }

    // Sync user record atomically
    const [userRow] = await db
      .insert(users)
      .values({
        uid: decoded.uid,
        email,
        fullName: decoded.name ?? null,
        role: 'customer',
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: { email, fullName: decoded.name ?? null },
      })
      .returning();

    const envAdminEmail = (process.env['ADMIN_EMAIL'] ?? 'jostyn.tenorio10@gmail.com')
      .trim()
      .toLowerCase();

    const adminRows = await db
      .select()
      .from(admins)
      .where(eq(admins.email, email))
      .limit(1);

    const isAuthorizedAdmin =
      (adminRows[0]?.isActive ?? false) || email === envAdminEmail;

    if (!isAuthorizedAdmin) {
      res.status(403).json({
        error: 'Tu cuenta no tiene permisos de administrador en Lumina Velas.',
      });
      return;
    }

    if (adminRows.length === 0) {
      await db
        .insert(admins)
        .values({
          userId: userRow.id,
          email,
          isActive: true,
        })
        .onConflictDoNothing();
    }

    req.admin = { type: 'firebase', email, uid: decoded.uid };
    next();
  } catch (error) {
    console.error('Admin verification failed:', error);
    res.status(401).json({ error: 'Sesión inválida o expirada.' });
  }
};
