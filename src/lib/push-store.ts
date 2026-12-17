import { get, list, put } from "@vercel/blob";
import { getDb } from "./db";

export interface PushSubEntry {
  endpoint: string;
  p256dh: string;
  auth: string;
  userAgent?: string;
  updatedAt: string;
}

export interface PersistentPushSettings {
  enabled: number;
  paused_until: string | null;
  start_hour: number;
  end_hour: number;
  interval_minutes: number;
  timezone: string;
  last_sent_slot: string | null;
}

export interface PersistentPushUserRecord {
  userId: string;
  userName: string;
  settings: PersistentPushSettings;
  subscriptions: PushSubEntry[];
}

function hasBlobStorage(): boolean {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN?.trim());
}

function blobPathForUser(userId: string): string {
  const safeId = userId.replace(/[^a-zA-Z0-9_-]/g, "_");
  return `push/subs/${safeId}.json`;
}

function readLocalRecord(userId: string): PersistentPushUserRecord | null {
  const db = getDb();
  const userRow = db.prepare("SELECT id, name FROM users WHERE id = ?").get(userId) as
    | { id: string; name: string }
    | undefined;
  if (!userRow) return null;

  const settingsRow = db
    .prepare("SELECT * FROM reminder_settings WHERE user_id = ?")
    .get(userId) as PersistentPushSettings | undefined;

  const subRows = db
    .prepare("SELECT endpoint, p256dh, auth, user_agent, created_at FROM push_subscriptions WHERE user_id = ?")
    .all(userId) as Array<{
    endpoint: string;
    p256dh: string;
    auth: string;
    user_agent: string | null;
    created_at: string;
  }>;

  return {
    userId: userRow.id,
    userName: userRow.name,
    settings: settingsRow || {
      enabled: 1,
      paused_until: null,
      start_hour: 6,
      end_hour: 22,
      interval_minutes: 60,
      timezone: "Asia/Kolkata",
      last_sent_slot: null,
    },
    subscriptions: subRows.map((s) => ({
      endpoint: s.endpoint,
      p256dh: s.p256dh,
      auth: s.auth,
      userAgent: s.user_agent || undefined,
      updatedAt: s.created_at,
    })),
  };
}

export async function getUserPushRecord(
  userId: string,
  fallbackName?: string
): Promise<PersistentPushUserRecord | null> {
  if (hasBlobStorage()) {
    try {
      const res = await get(blobPathForUser(userId), { access: "private" });
      if (res && res.statusCode === 200 && res.stream) {
        const txt = await new Response(res.stream).text();
        return JSON.parse(txt) as PersistentPushUserRecord;
      }
    } catch {
      // Fall through to local record
    }
  }
  const local = readLocalRecord(userId);
  if (local) return local;
  if (!fallbackName) return null;
  return {
    userId,
    userName: fallbackName,
    settings: {
      enabled: 1,
      paused_until: null,
      start_hour: 6,
      end_hour: 22,
      interval_minutes: 60,
      timezone: "Asia/Kolkata",
      last_sent_slot: null,
    },
    subscriptions: [],
  };
}

export async function saveUserPushRecord(record: PersistentPushUserRecord): Promise<void> {
  if (!hasBlobStorage()) return;
  await put(blobPathForUser(record.userId), JSON.stringify(record), {
    access: "private",
    allowOverwrite: true,
    contentType: "application/json",
  });
}

export async function listAllPushRecords(): Promise<PersistentPushUserRecord[]> {
  if (hasBlobStorage()) {
    const records: PersistentPushUserRecord[] = [];
    let cursor: string | undefined;
    do {
      const page = await list({ prefix: "push/subs/", cursor });
      for (const blob of page.blobs) {
        try {
          const res = await get(blob.pathname, { access: "private" });
          if (res && res.statusCode === 200 && res.stream) {
            const txt = await new Response(res.stream).text();
            records.push(JSON.parse(txt) as PersistentPushUserRecord);
          }
        } catch {
          // Skip malformed record
        }
      }
      cursor = page.hasMore ? page.cursor : undefined;
    } while (cursor);
    return records;
  }

  const db = getDb();
  const userIds = db
    .prepare(
      `SELECT DISTINCT u.id
       FROM users u
       JOIN push_subscriptions ps ON ps.user_id = u.id`
    )
    .all() as Array<{ id: string }>;

  const records: PersistentPushUserRecord[] = [];
  for (const row of userIds) {
    const rec = readLocalRecord(row.id);
    if (rec && rec.subscriptions.length > 0) records.push(rec);
  }
  return records;
}
