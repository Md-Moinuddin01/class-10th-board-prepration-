import { get, list, put } from "@vercel/blob";
import { getDb } from "./db";
import { listAllPushRecords } from "./push-store";

const ACTIVITY_PREFIX = "activity/users/";

export interface UserActivitySnapshot {
  userId: string;
  name: string;
  email: string;
  role: "student" | "admin";
  createdAt: string;
  lastSeenAt: string;
  activeMinutes: number;
  loginCount: number;
  totalChapters: number;
  completedChapters: number;
  syllabusPct: number;
  totalAnswered: number;
  totalCorrect: number;
  accuracyPct: number;
  studyDaysCount: number;
}

export interface AdminUserReport extends UserActivitySnapshot {
  pushDevices: number;
}

function blobEnabled(): boolean {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN);
}

function blobPath(userId: string): string {
  return `${ACTIVITY_PREFIX}${encodeURIComponent(userId)}.json`;
}

async function getBlobRecord(userId: string): Promise<UserActivitySnapshot | null> {
  if (!blobEnabled()) return null;
  try {
    const res = await get(blobPath(userId), { access: "private" });
    if (!res || res.statusCode !== 200 || !res.stream) return null;
    const text = await new Response(res.stream).text();
    return JSON.parse(text) as UserActivitySnapshot;
  } catch {
    return null;
  }
}

async function putBlobRecord(snapshot: UserActivitySnapshot): Promise<void> {
  if (!blobEnabled()) return;
  await put(blobPath(snapshot.userId), JSON.stringify(snapshot), {
    access: "private",
    allowOverwrite: true,
    contentType: "application/json",
  });
}

function computeLocalSnapshot(userId: string): UserActivitySnapshot | null {
  const db = getDb();
  const userRow = db
    .prepare(
      `SELECT id, name, email, role, second_language, created_at,
              COALESCE(last_seen_at, created_at) as last_seen_at,
              COALESCE(active_minutes, 0) as active_minutes,
              COALESCE(login_count, 1) as login_count
       FROM users WHERE id = ?`
    )
    .get(userId) as
    | {
        id: string;
        name: string;
        email: string;
        role: "student" | "admin";
        second_language: string;
        created_at: string;
        last_seen_at: string;
        active_minutes: number;
        login_count: number;
      }
    | undefined;

  if (!userRow) return null;

  const activeSecondLang = userRow.second_language === "urdu" ? "urdu" : "sanskrit";
  const chapterStats = db
    .prepare(
      `SELECT
         COUNT(*) as total_chapters,
         COALESCE(SUM(CASE WHEN COALESCE(p.is_completed, 0) = 1 THEN 1 ELSE 0 END), 0) as completed_chapters
       FROM chapters c
       LEFT JOIN user_chapter_progress p ON p.chapter_id = c.id AND p.user_id = ?
       WHERE c.subject_id NOT IN ('sanskrit', 'urdu') OR c.subject_id = ?`
    )
    .get(userId, activeSecondLang) as {
    total_chapters: number;
    completed_chapters: number;
  };

  const attemptStats = db
    .prepare(
      `SELECT
         COUNT(*) as total_answered,
         COALESCE(SUM(CASE WHEN is_correct = 1 THEN 1 ELSE 0 END), 0) as total_correct
       FROM user_question_attempts
       WHERE user_id = ?`
    )
    .get(userId) as {
    total_answered: number;
    total_correct: number;
  };

  const daysRow = db
    .prepare("SELECT COUNT(*) as c FROM study_activity_days WHERE user_id = ?")
    .get(userId) as { c: number };

  const totalChapters = chapterStats.total_chapters || 0;
  const completedChapters = chapterStats.completed_chapters || 0;
  const totalAnswered = attemptStats.total_answered || 0;
  const totalCorrect = attemptStats.total_correct || 0;

  return {
    userId: userRow.id,
    name: userRow.name,
    email: userRow.email,
    role: userRow.role,
    createdAt: userRow.created_at,
    lastSeenAt: userRow.last_seen_at,
    activeMinutes: userRow.active_minutes || 0,
    loginCount: userRow.login_count || 1,
    totalChapters,
    completedChapters,
    syllabusPct: totalChapters > 0 ? Math.round((completedChapters / totalChapters) * 100) : 0,
    totalAnswered,
    totalCorrect,
    accuracyPct: totalAnswered > 0 ? Math.round((totalCorrect / totalAnswered) * 100) : 0,
    studyDaysCount: daysRow.c || 0,
  };
}

export async function syncUserActivitySnapshot(
  userId: string,
  opts?: { addMinutes?: number; incrementLogin?: boolean }
): Promise<UserActivitySnapshot | null> {
  const db = getDb();
  const now = new Date().toISOString();
  const existingBlob = await getBlobRecord(userId);

  const localBefore = db
    .prepare(
      "SELECT COALESCE(active_minutes, 0) as active_minutes, COALESCE(login_count, 1) as login_count FROM users WHERE id = ?"
    )
    .get(userId) as { active_minutes: number; login_count: number } | undefined;

  if (!localBefore) return existingBlob;

  const baseMinutes = Math.max(localBefore.active_minutes, existingBlob?.activeMinutes || 0);
  const baseLogins = Math.max(localBefore.login_count, existingBlob?.loginCount || 0);
  const addMin = Math.max(0, Math.min(5, Math.floor(opts?.addMinutes || 0)));
  const addLogin = opts?.incrementLogin ? 1 : 0;

  db.prepare(
    `UPDATE users
     SET last_seen_at = ?, active_minutes = ?, login_count = ?
     WHERE id = ?`
  ).run(now, baseMinutes + addMin, baseLogins + addLogin, userId);

  const localSnapshot = computeLocalSnapshot(userId);
  if (!localSnapshot) return existingBlob;

  // Preserve highest progress counters across ephemeral cold starts on serverless
  const merged: UserActivitySnapshot = existingBlob
    ? {
        ...localSnapshot,
        lastSeenAt: now,
        activeMinutes: Math.max(localSnapshot.activeMinutes, existingBlob.activeMinutes),
        loginCount: Math.max(localSnapshot.loginCount, existingBlob.loginCount),
        totalChapters: localSnapshot.totalChapters || existingBlob.totalChapters,
        completedChapters: Math.max(localSnapshot.completedChapters, existingBlob.completedChapters),
        totalAnswered: Math.max(localSnapshot.totalAnswered, existingBlob.totalAnswered),
        totalCorrect: Math.max(localSnapshot.totalCorrect, existingBlob.totalCorrect),
        studyDaysCount: Math.max(localSnapshot.studyDaysCount, existingBlob.studyDaysCount),
        syllabusPct: 0,
        accuracyPct: 0,
      }
    : localSnapshot;

  merged.syllabusPct =
    merged.totalChapters > 0 ? Math.round((merged.completedChapters / merged.totalChapters) * 100) : 0;
  merged.accuracyPct =
    merged.totalAnswered > 0 ? Math.round((merged.totalCorrect / merged.totalAnswered) * 100) : 0;

  await putBlobRecord(merged);
  return merged;
}

export async function listAllUserActivities(): Promise<AdminUserReport[]> {
  const mergedMap = new Map<string, UserActivitySnapshot>();

  const db = getDb();
  const localUsers = db.prepare("SELECT id FROM users").all() as Array<{ id: string }>;
  for (const row of localUsers) {
    const snap = computeLocalSnapshot(row.id);
    if (snap) mergedMap.set(snap.email.toLowerCase(), snap);
  }

  if (blobEnabled()) {
    let cursor: string | undefined;
    const blobs: Array<{ pathname: string }> = [];
    do {
      const page = await list({ prefix: ACTIVITY_PREFIX, cursor });
      blobs.push(...page.blobs);
      cursor = page.hasMore ? page.cursor : undefined;
    } while (cursor);

    const records = await Promise.all(
      blobs.map(async (b) => {
        try {
          const res = await get(b.pathname, { access: "private" });
          if (!res || res.statusCode !== 200 || !res.stream) return null;
          return JSON.parse(await new Response(res.stream).text()) as UserActivitySnapshot;
        } catch {
          return null;
        }
      })
    );

    const pushRecords = await listAllPushRecords();
    const pushMap = new Map<string, number>();
    for (const pr of pushRecords) {
      pushMap.set(pr.userId, pr.subscriptions.length);
    }

    for (const rec of records) {
      if (!rec) continue;
      const key = rec.email.toLowerCase();
      const existing = mergedMap.get(key);
      if (!existing) {
        mergedMap.set(key, rec);
      } else {
        const totalChapters = existing.totalChapters || rec.totalChapters;
        const completedChapters = Math.max(existing.completedChapters, rec.completedChapters);
        const totalAnswered = Math.max(existing.totalAnswered, rec.totalAnswered);
        const totalCorrect = Math.max(existing.totalCorrect, rec.totalCorrect);
        const preferredUserId =
          rec.userId.startsWith("admin-") || rec.userId.startsWith("g-") ? rec.userId : existing.userId;
        mergedMap.set(key, {
          ...existing,
          userId: preferredUserId,
          lastSeenAt: existing.lastSeenAt > rec.lastSeenAt ? existing.lastSeenAt : rec.lastSeenAt,
          activeMinutes: Math.max(existing.activeMinutes, rec.activeMinutes),
          loginCount: Math.max(existing.loginCount, rec.loginCount),
          totalChapters,
          completedChapters,
          syllabusPct: totalChapters > 0 ? Math.round((completedChapters / totalChapters) * 100) : 0,
          totalAnswered,
          totalCorrect,
          accuracyPct: totalAnswered > 0 ? Math.round((totalCorrect / totalAnswered) * 100) : 0,
          studyDaysCount: Math.max(existing.studyDaysCount, rec.studyDaysCount),
        });
      }
    }

    const listOut: AdminUserReport[] = Array.from(mergedMap.values()).map((u) => ({
      ...u,
      pushDevices: pushMap.get(u.userId) || 0,
    }));

    listOut.sort((a, b) => (a.lastSeenAt < b.lastSeenAt ? 1 : -1));
    return listOut;
  }

  const pushRecords = await listAllPushRecords();
  const pushMap = new Map<string, number>();
  for (const pr of pushRecords) {
    pushMap.set(pr.userId, pr.subscriptions.length);
  }

  const listOut: AdminUserReport[] = Array.from(mergedMap.values()).map((u) => ({
    ...u,
    pushDevices: pushMap.get(u.userId) || 0,
  }));

  listOut.sort((a, b) => (a.lastSeenAt < b.lastSeenAt ? 1 : -1));
  return listOut;
}
