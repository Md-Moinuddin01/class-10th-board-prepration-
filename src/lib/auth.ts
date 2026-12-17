import crypto from "node:crypto";
import { cookies } from "next/headers";
import { getDb } from "./db";
import { ensureSeeded, seedUserDefaults } from "./seed";

export const SESSION_COOKIE_NAME = "jauhar_session";
export const ADMIN_COOKIE_NAME = "jauhar_admin_token";
const SESSION_TTL_DAYS = 30;

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: "student" | "admin";
  preferred_lang: "en" | "hi";
  second_language: "sanskrit" | "urdu";
  wallpaper_choice: number;
}

function getSessionSecret(): string {
  return process.env.SESSION_SECRET || "dev-local-fallback-secret-change-in-prod";
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(":");
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const keyBuf = Buffer.from(keyHex, "hex");
  const derived = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derived.length) return false;
  return crypto.timingSafeEqual(keyBuf, derived);
}

function signSessionId(sessionId: string): string {
  const sig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(sessionId)
    .digest("hex");
  return `${sessionId}.${sig}`;
}

function verifySignedSessionId(cookieVal: string): string | null {
  const dot = cookieVal.lastIndexOf(".");
  if (dot <= 0) return null;
  const sessionId = cookieVal.slice(0, dot);
  const sig = cookieVal.slice(dot + 1);
  const expected = crypto
    .createHmac("sha256", getSessionSecret())
    .update(sessionId)
    .digest("hex");
  const sigBuf = Buffer.from(sig, "utf8");
  const expBuf = Buffer.from(expected, "utf8");
  if (sigBuf.length !== expBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expBuf)) return null;
  return sessionId;
}

export function createSession(userId: string): { token: string; expiresAt: Date } {
  const db = getDb();
  const sessionId = crypto.randomUUID();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000);
  db.prepare(`
    INSERT INTO sessions (id, user_id, expires_at, created_at)
    VALUES (?, ?, ?, ?)
  `).run(sessionId, userId, expiresAt.toISOString(), now.toISOString());

  return { token: signSessionId(sessionId), expiresAt };
}

export function deleteSessionByCookie(cookieVal: string | undefined): void {
  if (!cookieVal) return;
  const sessionId = verifySignedSessionId(cookieVal);
  if (!sessionId) return;
  const db = getDb();
  db.prepare("DELETE FROM sessions WHERE id = ?").run(sessionId);
}

export async function getCurrentUser(): Promise<AuthUser | null> {
  ensureSeeded();
  const cookieStore = await cookies();
  const raw = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!raw) return null;
  const sessionId = verifySignedSessionId(raw);
  if (!sessionId) return null;

  const db = getDb();
  const row = db
    .prepare(
      `SELECT u.id, u.name, u.email, u.role, u.preferred_lang, u.second_language, u.wallpaper_choice, s.expires_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.id = ?`
    )
    .get(sessionId) as (AuthUser & { expires_at: string }) | undefined;

  if (!row) return null;
  if (new Date(row.expires_at).getTime() < Date.now()) {
    db.prepare("DELETE FROM sessions WHERE id = ?").run(sessionId);
    return null;
  }

  seedUserDefaults(row.id);

  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    preferred_lang: row.preferred_lang,
    second_language: row.second_language,
    wallpaper_choice: row.wallpaper_choice ?? 1,
  };
}

export function verifyAdminPassword(candidate: string): boolean {
  const expected = process.env.ADMIN_PASSWORD || "";
  if (!expected || !candidate) return false;
  const a = Buffer.from(candidate, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function createAdminUnlockToken(userId: string): { token: string; expiresAt: Date } {
  const expiresAt = new Date(Date.now() + 12 * 60 * 60 * 1000);
  const payload = `${userId}:${expiresAt.getTime()}`;
  const sig = crypto.createHmac("sha256", getSessionSecret()).update(payload).digest("hex");
  return { token: `${payload}.${sig}`, expiresAt };
}

export async function isAdminAuthorized(user: AuthUser | null): Promise<boolean> {
  if (!user) return false;
  if (user.role === "admin") return true;

  const cookieStore = await cookies();
  const raw = cookieStore.get(ADMIN_COOKIE_NAME)?.value;
  if (!raw) return false;

  const dot = raw.lastIndexOf(".");
  if (dot <= 0) return false;
  const payload = raw.slice(0, dot);
  const sig = raw.slice(dot + 1);
  const expected = crypto.createHmac("sha256", getSessionSecret()).update(payload).digest("hex");

  const sigBuf = Buffer.from(sig, "utf8");
  const expBuf = Buffer.from(expected, "utf8");
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return false;
  }

  const [tokenUserId, expMsStr] = payload.split(":");
  const expMs = Number(expMsStr);
  if (tokenUserId !== user.id || Number.isNaN(expMs) || expMs < Date.now()) {
    return false;
  }
  return true;
}
