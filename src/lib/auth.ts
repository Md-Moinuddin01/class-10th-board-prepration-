import crypto from "node:crypto";
import { cookies } from "next/headers";
import { getDb } from "./db";
import { ensureCoreSeeded, seedUserDefaults } from "./seed";

export const SESSION_COOKIE_NAME = "jauhar_session";
export const ADMIN_COOKIE_NAME = "jauhar_admin_token";
const SESSION_TTL_DAYS = 365;

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: "student" | "admin";
  preferred_lang: "en" | "hi";
  second_language: "sanskrit" | "urdu";
  wallpaper_choice: number;
}

interface SessionPayload {
  sid: string;
  uid: string;
  name: string;
  email: string;
  role: "student" | "admin";
  preferred_lang: "en" | "hi";
  second_language: "sanskrit" | "urdu";
  wallpaper_choice: number;
  exp: number;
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

function signPayload(encodedPayload: string): string {
  return crypto
    .createHmac("sha256", getSessionSecret())
    .update(encodedPayload)
    .digest("hex");
}

export function encodeSignedSession(user: AuthUser, existingSid?: string): {
  token: string;
  expiresAt: Date;
  sid: string;
} {
  const sid = existingSid || crypto.randomUUID();
  const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000);
  const payload: SessionPayload = {
    sid,
    uid: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    preferred_lang: user.preferred_lang,
    second_language: user.second_language,
    wallpaper_choice: user.wallpaper_choice ?? 1,
    exp: expiresAt.getTime(),
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = signPayload(encoded);
  return { token: `${encoded}.${sig}`, expiresAt, sid };
}

function decodeSignedSession(cookieVal: string): SessionPayload | null {
  const dot = cookieVal.lastIndexOf(".");
  if (dot <= 0) return null;
  const left = cookieVal.slice(0, dot);
  const sig = cookieVal.slice(dot + 1);
  const expected = signPayload(left);
  const sigBuf = Buffer.from(sig, "utf8");
  const expBuf = Buffer.from(expected, "utf8");
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  // Support both self-contained base64url JSON payload and legacy UUID sessionId
  if (/^[0-9a-f-]{36}$/i.test(left)) {
    return {
      sid: left,
      uid: "",
      name: "",
      email: "",
      role: "student",
      preferred_lang: "en",
      second_language: "sanskrit",
      wallpaper_choice: 1,
      exp: Date.now() + 86400000,
    };
  }

  try {
    const parsed = JSON.parse(Buffer.from(left, "base64url").toString("utf8")) as SessionPayload;
    if (!parsed.sid || !parsed.uid || !parsed.email || parsed.exp < Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function createSession(
  userOrId: AuthUser | string
): { token: string; expiresAt: Date } {
  const db = getDb();
  let userObj: AuthUser | undefined;

  if (typeof userOrId === "string") {
    userObj = db
      .prepare(
        "SELECT id, name, email, role, preferred_lang, second_language, wallpaper_choice FROM users WHERE id = ?"
      )
      .get(userOrId) as AuthUser | undefined;
    if (!userObj) {
      throw new Error("User not found for session creation");
    }
  } else {
    userObj = userOrId;
  }

  const { token, expiresAt, sid } = encodeSignedSession(userObj);
  db.prepare(`
    INSERT OR IGNORE INTO sessions (id, user_id, expires_at, created_at)
    VALUES (?, ?, ?, ?)
  `).run(sid, userObj.id, expiresAt.toISOString(), new Date().toISOString());

  return { token, expiresAt };
}

export function deleteSessionByCookie(cookieVal: string | undefined): void {
  if (!cookieVal) return;
  const decoded = decodeSignedSession(cookieVal);
  if (!decoded) return;
  const db = getDb();
  db.prepare("DELETE FROM sessions WHERE id = ?").run(decoded.sid);
  db.prepare("INSERT OR IGNORE INTO revoked_sessions (sid, revoked_at) VALUES (?, ?)").run(
    decoded.sid,
    new Date().toISOString()
  );
}

export async function getCurrentUser(): Promise<AuthUser | null> {
  ensureCoreSeeded();
  const cookieStore = await cookies();
  const raw = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!raw) return null;

  const decoded = decodeSignedSession(raw);
  if (!decoded) return null;

  const db = getDb();
  const revoked = db
    .prepare("SELECT sid FROM revoked_sessions WHERE sid = ?")
    .get(decoded.sid);
  if (revoked) return null;

  // Legacy UUID session path
  if (!decoded.uid) {
    const row = db
      .prepare(
        `SELECT u.id, u.name, u.email, u.role, u.preferred_lang, u.second_language, u.wallpaper_choice, s.expires_at
         FROM sessions s
         JOIN users u ON u.id = s.user_id
         WHERE s.id = ?`
      )
      .get(decoded.sid) as (AuthUser & { expires_at: string }) | undefined;
    if (!row || new Date(row.expires_at).getTime() < Date.now()) return null;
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

  // Self-contained signed session: check DB by id or email, auto-rehydrate cleanly across serverless /tmp cold starts
  let userRow = db
    .prepare(
      "SELECT id, name, email, role, preferred_lang, second_language, wallpaper_choice FROM users WHERE id = ? OR LOWER(email) = LOWER(?)"
    )
    .get(decoded.uid, decoded.email) as AuthUser | undefined;

  if (!userRow) {
    db.prepare(`
      INSERT OR IGNORE INTO users (id, name, email, role, preferred_lang, second_language, wallpaper_choice, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      decoded.uid,
      decoded.name,
      decoded.email,
      decoded.role,
      decoded.preferred_lang,
      decoded.second_language,
      decoded.wallpaper_choice ?? 1,
      new Date().toISOString()
    );
    userRow = db
      .prepare(
        "SELECT id, name, email, role, preferred_lang, second_language, wallpaper_choice FROM users WHERE id = ? OR LOWER(email) = LOWER(?)"
      )
      .get(decoded.uid, decoded.email) as AuthUser | undefined;
  }

  if (!userRow) return null;

  db.prepare(`
    INSERT OR IGNORE INTO sessions (id, user_id, expires_at, created_at)
    VALUES (?, ?, ?, ?)
  `).run(
    decoded.sid,
    userRow.id,
    new Date(decoded.exp).toISOString(),
    new Date().toISOString()
  );

  seedUserDefaults(userRow.id);

  return {
    id: userRow.id,
    name: userRow.name,
    email: userRow.email,
    role: userRow.role,
    preferred_lang: userRow.preferred_lang,
    second_language: userRow.second_language,
    wallpaper_choice: userRow.wallpaper_choice ?? 1,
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
