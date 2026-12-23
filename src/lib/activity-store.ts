import { get, list, put } from "@vercel/blob";
import { getDb } from "./db";
import { listAllPushRecords } from "./push-store";
import { ensureCoreSeeded, ensureQuestionsSeeded, getSeededQuestionCounts } from "./seed";
import { hydrateAllUserPracticeFromBlob, PracticeSessionItemDetail } from "./practice-store";
import { getFirebaseDirectoryUsers } from "./firebase-directory";

const ACTIVITY_PREFIX = "activity/users/";
const MAX_OPEN_TIMESTAMPS = 100;
const ADMIN_USERS_CACHE_TTL_MS = 15_000;

declare global {
  // eslint-disable-next-line no-var
  var __jauharAdminUsersCache:
    | { users: AdminUserReport[]; liveSyncEnabled: boolean; expiresAt: number }
    | undefined;
}

export function invalidateAdminUsersCache(): void {
  globalThis.__jauharAdminUsersCache = undefined;
}

export interface UserActivitySnapshot {
  userId: string;
  name: string;
  email: string;
  role: "student" | "admin";
  secondLanguage: "sanskrit" | "urdu";
  createdAt: string;
  lastSeenAt: string;
  activeMinutes: number;
  activeSeconds: number;
  loginCount: number;
  openCount: number;
  openTimestamps: string[];
  totalChapters: number;
  completedChapters: number;
  syllabusPct: number;
  totalAnswered: number;
  totalCorrect: number;
  accuracyPct: number;
  studyDaysCount: number;
  firebaseUid?: string;
  lastTab?: string;
  lastChapterId?: string;
  lastPracticedTitle?: string;
  lastPracticedSubject?: string;
  lastPracticedAt?: string;
}

export interface AdminUserReport extends UserActivitySnapshot {
  pushDevices: number;
}

export interface SubjectBreakdownItem {
  subjectId: string;
  name_en: string;
  name_hi: string;
  totalChapters: number;
  completedChapters: number;
  remainingChapters: number;
  totalPublishedMcqs: number;
  answeredCount: number;
  correctCount: number;
  remainingMcqs: number;
  accuracyPct: number;
  status: "completed" | "in_progress" | "remaining";
}

export interface ChapterBreakdownItem {
  chapterId: string;
  subjectId: string;
  subjectName: string;
  sectionEn: string;
  chapterNumber: number;
  titleEn: string;
  titleHi: string;
  publishedCount: number;
  answeredCount: number;
  correctCount: number;
  retryCount: number;
  isCompleted: boolean;
  status: "completed" | "in_progress" | "remaining";
}

export interface RecentSessionSummary {
  id: string;
  chapterId: string;
  chapterTitle: string;
  subjectName: string;
  mode: string;
  totalQuestions: number;
  correctCount: number;
  wrongCount: number;
  completedAt: string;
  items: PracticeSessionItemDetail[];
}

export interface LatestAttemptPreview {
  questionId: string;
  chapterId: string;
  chapterTitle: string;
  subjectName: string;
  questionEn: string;
  optionsEn: string[];
  correctIndex: number;
  selectedIndex: number;
  isCorrect: boolean;
  updatedAt: string;
}

export interface DetailedUserReport {
  profile: AdminUserReport & { totalWrongRetry: number };
  subjectBreakdown: SubjectBreakdownItem[];
  chapterBreakdown: ChapterBreakdownItem[];
  recentSessions: RecentSessionSummary[];
  latestAttempts: LatestAttemptPreview[];
}

function blobEnabled(): boolean {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN);
}

function blobPath(userId: string): string {
  return `${ACTIVITY_PREFIX}${encodeURIComponent(userId)}.json`;
}

function mergeTimestamps(a: string[] | undefined, b: string[] | undefined): string[] {
  const set = new Set<string>();
  for (const t of a || []) if (t) set.add(t);
  for (const t of b || []) if (t) set.add(t);
  return Array.from(set)
    .sort((x, y) => (x < y ? 1 : -1))
    .slice(0, MAX_OPEN_TIMESTAMPS);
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

function parseTimestamps(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function computeLocalSnapshot(userId: string): UserActivitySnapshot | null {
  const db = getDb();
  const userRow = db
    .prepare(
      `SELECT id, name, email, google_id, role, second_language, created_at,
              COALESCE(last_seen_at, created_at) as last_seen_at,
              COALESCE(active_minutes, 0) as active_minutes,
              COALESCE(active_seconds, 0) as active_seconds,
              COALESCE(login_count, 1) as login_count,
              COALESCE(open_count, 0) as open_count,
              COALESCE(open_timestamps_json, '[]') as open_timestamps_json,
              last_tab,
              last_chapter_id
       FROM users WHERE id = ?`
    )
    .get(userId) as
    | {
        id: string;
        name: string;
        email: string;
        google_id: string | null;
        role: "student" | "admin";
        second_language: string;
        created_at: string;
        last_seen_at: string;
        active_minutes: number;
        active_seconds: number;
        login_count: number;
        open_count: number;
        open_timestamps_json: string;
        last_tab: string | null;
        last_chapter_id: string | null;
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

  const lastWorkRow = db
    .prepare(
      `SELECT c.title_en as chapter_title, s.name_en as subject_name, p.last_practiced_at as practiced_at
       FROM user_chapter_progress p
       JOIN chapters c ON c.id = p.chapter_id
       JOIN subjects s ON s.id = c.subject_id
       WHERE p.user_id = ? AND p.last_practiced_at IS NOT NULL
       ORDER BY p.last_practiced_at DESC
       LIMIT 1`
    )
    .get(userId) as
    | { chapter_title: string; subject_name: string; practiced_at: string }
    | undefined;

  const totalChapters = chapterStats.total_chapters || 0;
  const completedChapters = chapterStats.completed_chapters || 0;
  const totalAnswered = attemptStats.total_answered || 0;
  const totalCorrect = attemptStats.total_correct || 0;
  const activeSeconds = Math.max(userRow.active_seconds || 0, (userRow.active_minutes || 0) * 60);
  const openTimestamps = parseTimestamps(userRow.open_timestamps_json);
  const openCount = Math.max(userRow.open_count || 0, openTimestamps.length);

  return {
    userId: userRow.id,
    name: userRow.name,
    email: userRow.email,
    role: userRow.role,
    secondLanguage: activeSecondLang,
    createdAt: userRow.created_at,
    lastSeenAt: userRow.last_seen_at,
    activeMinutes: Math.floor(activeSeconds / 60),
    activeSeconds,
    loginCount: userRow.login_count || 1,
    openCount,
    openTimestamps,
    totalChapters,
    completedChapters,
    syllabusPct: totalChapters > 0 ? Math.round((completedChapters / totalChapters) * 100) : 0,
    totalAnswered,
    totalCorrect,
    accuracyPct: totalAnswered > 0 ? Math.round((totalCorrect / totalAnswered) * 100) : 0,
    studyDaysCount: daysRow.c || 0,
    firebaseUid:
      userRow.google_id || (userRow.id.startsWith("g-") ? userRow.id.slice(2) : undefined),
    lastTab: userRow.last_tab || undefined,
    lastChapterId: userRow.last_chapter_id || undefined,
    lastPracticedTitle: lastWorkRow?.chapter_title,
    lastPracticedSubject: lastWorkRow?.subject_name,
    lastPracticedAt: lastWorkRow?.practiced_at,
  };
}

/** Fast (<1ms) SQLite update used on hot paths before background Blob sync in `after()`. */
export function recordActivityFastSqlite(
  userId: string,
  opts?: {
    addSeconds?: number;
    addMinutes?: number;
    recordOpen?: boolean;
    incrementLogin?: boolean;
    lastTab?: string | null;
    lastChapterId?: string | null;
  }
): { activeSeconds: number; activeMinutes: number; openCount: number } {
  const db = getDb();
  const now = new Date().toISOString();

  const row = db
    .prepare(
      `SELECT COALESCE(active_minutes, 0) as active_minutes,
              COALESCE(active_seconds, 0) as active_seconds,
              COALESCE(login_count, 1) as login_count,
              COALESCE(open_count, 0) as open_count,
              COALESCE(open_timestamps_json, '[]') as open_timestamps_json,
              last_tab,
              last_chapter_id
       FROM users WHERE id = ?`
    )
    .get(userId) as
    | {
        active_minutes: number;
        active_seconds: number;
        login_count: number;
        open_count: number;
        open_timestamps_json: string;
        last_tab: string | null;
        last_chapter_id: string | null;
      }
    | undefined;

  if (!row) return { activeSeconds: 0, activeMinutes: 0, openCount: 0 };

  const addSec = Math.max(
    0,
    Math.min(300, Math.floor((opts?.addSeconds || 0) + (opts?.addMinutes || 0) * 60))
  );
  const nextSeconds = Math.max(row.active_seconds, row.active_minutes * 60) + addSec;
  const nextMinutes = Math.floor(nextSeconds / 60);
  const nextLogins = row.login_count + (opts?.incrementLogin ? 1 : 0);

  let timestamps = parseTimestamps(row.open_timestamps_json);
  let nextOpenCount = row.open_count;
  if (opts?.recordOpen) {
    nextOpenCount += 1;
    timestamps = [now, ...timestamps].slice(0, MAX_OPEN_TIMESTAMPS);
  }

  const nextTab = opts?.lastTab !== undefined ? opts.lastTab : row.last_tab;
  const nextChapter = opts?.lastChapterId !== undefined ? opts.lastChapterId : row.last_chapter_id;

  db.prepare(
    `UPDATE users
     SET last_seen_at = ?, active_minutes = ?, active_seconds = ?, login_count = ?, open_count = ?, open_timestamps_json = ?, last_tab = ?, last_chapter_id = ?
     WHERE id = ?`
  ).run(
    now,
    nextMinutes,
    nextSeconds,
    nextLogins,
    nextOpenCount,
    JSON.stringify(timestamps),
    nextTab,
    nextChapter,
    userId
  );

  invalidateAdminUsersCache();
  return { activeSeconds: nextSeconds, activeMinutes: nextMinutes, openCount: nextOpenCount };
}

export async function syncUserActivitySnapshot(
  userId: string,
  opts?: {
    addSeconds?: number;
    addMinutes?: number;
    recordOpen?: boolean;
    incrementLogin?: boolean;
    lastTab?: string | null;
    lastChapterId?: string | null;
    alreadyRecordedLocally?: boolean;
  }
): Promise<UserActivitySnapshot | null> {
  const db = getDb();
  const now = new Date().toISOString();

  if (!opts?.alreadyRecordedLocally) {
    recordActivityFastSqlite(userId, opts);
  }

  const existingBlob = await getBlobRecord(userId);
  const localSnapshot = computeLocalSnapshot(userId);
  if (!localSnapshot) return existingBlob;

  const blobSeconds = existingBlob
    ? Math.max(existingBlob.activeSeconds || 0, (existingBlob.activeMinutes || 0) * 60)
    : 0;
  const localSeconds = Math.max(localSnapshot.activeSeconds, localSnapshot.activeMinutes * 60);
  const mergedSeconds = opts?.alreadyRecordedLocally
    ? Math.max(localSeconds, blobSeconds) + Math.max(0, Math.min(300, Math.floor((opts?.addSeconds || 0) + (opts?.addMinutes || 0) * 60)))
    : Math.max(
        localSeconds,
        blobSeconds + Math.max(0, Math.min(300, Math.floor((opts?.addSeconds || 0) + (opts?.addMinutes || 0) * 60)))
      );

  const mergedTimestamps = mergeTimestamps(localSnapshot.openTimestamps, existingBlob?.openTimestamps);
  const mergedOpenCount = opts?.alreadyRecordedLocally
    ? Math.max(localSnapshot.openCount, (existingBlob?.openCount || 0) + (opts?.recordOpen ? 1 : 0), mergedTimestamps.length)
    : Math.max(localSnapshot.openCount, (existingBlob?.openCount || 0) + (opts?.recordOpen ? 1 : 0), mergedTimestamps.length);

  // Sync higher values back into SQLite if Blob had more
  if (
    mergedSeconds > localSnapshot.activeSeconds ||
    mergedOpenCount > localSnapshot.openCount ||
    mergedTimestamps.length > localSnapshot.openTimestamps.length ||
    (!localSnapshot.lastTab && existingBlob?.lastTab) ||
    (!localSnapshot.lastChapterId && existingBlob?.lastChapterId)
  ) {
    db.prepare(
      `UPDATE users SET active_seconds = ?, active_minutes = ?, open_count = ?, open_timestamps_json = ?,
        last_tab = COALESCE(last_tab, ?), last_chapter_id = COALESCE(last_chapter_id, ?)
       WHERE id = ?`
    ).run(
      mergedSeconds,
      Math.floor(mergedSeconds / 60),
      mergedOpenCount,
      JSON.stringify(mergedTimestamps),
      existingBlob?.lastTab || null,
      existingBlob?.lastChapterId || null,
      userId
    );
  }

  const merged: UserActivitySnapshot = existingBlob
    ? {
        ...localSnapshot,
        lastSeenAt: localSnapshot.lastSeenAt > existingBlob.lastSeenAt ? localSnapshot.lastSeenAt : existingBlob.lastSeenAt || now,
        activeSeconds: mergedSeconds,
        activeMinutes: Math.floor(mergedSeconds / 60),
        loginCount: Math.max(localSnapshot.loginCount, existingBlob.loginCount),
        openCount: mergedOpenCount,
        openTimestamps: mergedTimestamps,
        totalChapters: localSnapshot.totalChapters || existingBlob.totalChapters,
        completedChapters: Math.max(localSnapshot.completedChapters, existingBlob.completedChapters),
        totalAnswered: Math.max(localSnapshot.totalAnswered, existingBlob.totalAnswered),
        totalCorrect: Math.max(localSnapshot.totalCorrect, existingBlob.totalCorrect),
        studyDaysCount: Math.max(localSnapshot.studyDaysCount, existingBlob.studyDaysCount),
        firebaseUid: localSnapshot.firebaseUid || existingBlob.firebaseUid,
        lastTab: localSnapshot.lastTab || existingBlob.lastTab,
        lastChapterId: localSnapshot.lastChapterId !== undefined ? localSnapshot.lastChapterId : existingBlob.lastChapterId,
        lastPracticedTitle: localSnapshot.lastPracticedTitle || existingBlob.lastPracticedTitle,
        lastPracticedSubject: localSnapshot.lastPracticedSubject || existingBlob.lastPracticedSubject,
        lastPracticedAt:
          (localSnapshot.lastPracticedAt || "") > (existingBlob.lastPracticedAt || "")
            ? localSnapshot.lastPracticedAt
            : existingBlob.lastPracticedAt,
        syllabusPct: 0,
        accuracyPct: 0,
      }
    : localSnapshot;

  merged.syllabusPct =
    merged.totalChapters > 0 ? Math.round((merged.completedChapters / merged.totalChapters) * 100) : 0;
  merged.accuracyPct =
    merged.totalAnswered > 0 ? Math.round((merged.totalCorrect / merged.totalAnswered) * 100) : 0;

  await putBlobRecord(merged);
  invalidateAdminUsersCache();
  return merged;
}

export async function getResumeStateForUser(userId: string): Promise<{
  lastTab?: string;
  lastChapterId?: string;
}> {
  const db = getDb();
  const row = db
    .prepare("SELECT last_tab, last_chapter_id FROM users WHERE id = ?")
    .get(userId) as { last_tab: string | null; last_chapter_id: string | null } | undefined;
  if (row?.last_tab || row?.last_chapter_id) {
    return {
      lastTab: row.last_tab || undefined,
      lastChapterId: row.last_chapter_id || undefined,
    };
  }
  const blob = await getBlobRecord(userId);
  if (blob?.lastTab || blob?.lastChapterId) {
    db.prepare(
      "UPDATE users SET last_tab = COALESCE(last_tab, ?), last_chapter_id = COALESCE(last_chapter_id, ?) WHERE id = ?"
    ).run(blob.lastTab || null, blob.lastChapterId || null, userId);
    return { lastTab: blob.lastTab, lastChapterId: blob.lastChapterId };
  }
  return {};
}

export async function listAllUserActivities(opts?: {
  force?: boolean;
}): Promise<{ users: AdminUserReport[]; liveSyncEnabled: boolean }> {
  if (
    !opts?.force &&
    globalThis.__jauharAdminUsersCache &&
    globalThis.__jauharAdminUsersCache.expiresAt > Date.now()
  ) {
    return {
      users: globalThis.__jauharAdminUsersCache.users,
      liveSyncEnabled: globalThis.__jauharAdminUsersCache.liveSyncEnabled,
    };
  }

  ensureCoreSeeded();
  const mergedMap = new Map<string, UserActivitySnapshot>();

  const db = getDb();
  const localUsers = db.prepare("SELECT id FROM users").all() as Array<{ id: string }>;
  for (const row of localUsers) {
    const snap = computeLocalSnapshot(row.id);
    if (snap) mergedMap.set(snap.email.toLowerCase(), snap);
  }

  const pushPromise = listAllPushRecords();
  const firebaseDirPromise = getFirebaseDirectoryUsers({ force: opts?.force });

  const blobPromise = (async () => {
    if (!blobEnabled()) return [] as Array<UserActivitySnapshot | null>;
    let cursor: string | undefined;
    const blobs: Array<{ pathname: string }> = [];
    do {
      const page = await list({ prefix: ACTIVITY_PREFIX, cursor });
      blobs.push(...page.blobs);
      cursor = page.hasMore ? page.cursor : undefined;
    } while (cursor);

    return Promise.all(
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
  })();

  const [records, pushRecords, firebaseDir] = await Promise.all([
    blobPromise,
    pushPromise,
    firebaseDirPromise,
  ]);

  for (const rec of records) {
    if (!rec) continue;
    const key = rec.email.toLowerCase();
    const existing = mergedMap.get(key);
    const recSeconds = Math.max(rec.activeSeconds || 0, (rec.activeMinutes || 0) * 60);
    const recTimestamps = rec.openTimestamps || [];
    const recOpenCount = Math.max(rec.openCount || 0, recTimestamps.length);

    if (!existing) {
      mergedMap.set(key, {
        ...rec,
        secondLanguage: rec.secondLanguage === "urdu" ? "urdu" : "sanskrit",
        activeSeconds: recSeconds,
        activeMinutes: Math.floor(recSeconds / 60),
        openCount: recOpenCount,
        openTimestamps: recTimestamps,
        firebaseUid: rec.firebaseUid || (rec.userId.startsWith("g-") ? rec.userId.slice(2) : undefined),
      });
    } else {
      const totalChapters = existing.totalChapters || rec.totalChapters;
      const completedChapters = Math.max(existing.completedChapters, rec.completedChapters);
      const totalAnswered = Math.max(existing.totalAnswered, rec.totalAnswered);
      const totalCorrect = Math.max(existing.totalCorrect, rec.totalCorrect);
      const preferredUserId =
        rec.userId.startsWith("admin-") || rec.userId.startsWith("g-") ? rec.userId : existing.userId;
      const maxSeconds = Math.max(existing.activeSeconds, recSeconds);
      const mergedTs = mergeTimestamps(existing.openTimestamps, recTimestamps);
      mergedMap.set(key, {
        ...existing,
        userId: preferredUserId,
        lastSeenAt: existing.lastSeenAt > rec.lastSeenAt ? existing.lastSeenAt : rec.lastSeenAt,
        activeSeconds: maxSeconds,
        activeMinutes: Math.floor(maxSeconds / 60),
        loginCount: Math.max(existing.loginCount, rec.loginCount),
        openCount: Math.max(existing.openCount, recOpenCount, mergedTs.length),
        openTimestamps: mergedTs,
        totalChapters,
        completedChapters,
        syllabusPct: totalChapters > 0 ? Math.round((completedChapters / totalChapters) * 100) : 0,
        totalAnswered,
        totalCorrect,
        accuracyPct: totalAnswered > 0 ? Math.round((totalCorrect / totalAnswered) * 100) : 0,
        studyDaysCount: Math.max(existing.studyDaysCount, rec.studyDaysCount),
        firebaseUid: existing.firebaseUid || rec.firebaseUid || (preferredUserId.startsWith("g-") ? preferredUserId.slice(2) : undefined),
        lastTab: existing.lastTab || rec.lastTab,
        lastChapterId: existing.lastChapterId || rec.lastChapterId,
        lastPracticedTitle:
          (existing.lastPracticedAt || "") >= (rec.lastPracticedAt || "")
            ? existing.lastPracticedTitle || rec.lastPracticedTitle
            : rec.lastPracticedTitle,
        lastPracticedSubject:
          (existing.lastPracticedAt || "") >= (rec.lastPracticedAt || "")
            ? existing.lastPracticedSubject || rec.lastPracticedSubject
            : rec.lastPracticedSubject,
        lastPracticedAt:
          (existing.lastPracticedAt || "") >= (rec.lastPracticedAt || "")
            ? existing.lastPracticedAt
            : rec.lastPracticedAt,
      });
    }
  }

  // Merge all Firebase Auth accounts so every Firebase user is always visible in Admin
  const defaultTotalChapters = (
    db
      .prepare("SELECT COUNT(*) as c FROM chapters WHERE subject_id NOT IN ('sanskrit', 'urdu') OR subject_id = 'sanskrit'")
      .get() as { c: number }
  ).c;

  for (const fb of firebaseDir.users) {
    const key = fb.email.toLowerCase();
    const existing = mergedMap.get(key);
    if (!existing) {
      mergedMap.set(key, {
        userId: fb.userId,
        name: fb.name,
        email: fb.email,
        role: "student",
        secondLanguage: "sanskrit",
        createdAt: fb.createdAt,
        lastSeenAt: fb.lastSignedInAt,
        activeMinutes: 0,
        activeSeconds: 0,
        loginCount: 1,
        openCount: 1,
        openTimestamps: [fb.lastSignedInAt],
        totalChapters: defaultTotalChapters,
        completedChapters: 0,
        syllabusPct: 0,
        totalAnswered: 0,
        totalCorrect: 0,
        accuracyPct: 0,
        studyDaysCount: 0,
        firebaseUid: fb.uid,
      });
    } else {
      mergedMap.set(key, {
        ...existing,
        firebaseUid: existing.firebaseUid || fb.uid,
        lastSeenAt: existing.lastSeenAt > fb.lastSignedInAt ? existing.lastSeenAt : fb.lastSignedInAt,
      });
    }
  }

  const pushMap = new Map<string, number>();
  for (const pr of pushRecords) {
    pushMap.set(pr.userId, pr.subscriptions.length);
  }

  const listOut: AdminUserReport[] = Array.from(mergedMap.values()).map((u) => ({
    ...u,
    pushDevices: pushMap.get(u.userId) || 0,
  }));

  listOut.sort((a, b) => (a.lastSeenAt < b.lastSeenAt ? 1 : -1));
  globalThis.__jauharAdminUsersCache = {
    users: listOut,
    liveSyncEnabled: firebaseDir.liveSyncEnabled,
    expiresAt: Date.now() + ADMIN_USERS_CACHE_TTL_MS,
  };
  return { users: listOut, liveSyncEnabled: firebaseDir.liveSyncEnabled };
}

export async function getDetailedUserActivity(userId: string): Promise<DetailedUserReport | null> {
  ensureCoreSeeded();

  const { users: allUsers } = await listAllUserActivities();
  const profileMatch = allUsers.find(
    (u) => u.userId === userId || (u.firebaseUid && u.firebaseUid === userId)
  );
  if (!profileMatch) return null;

  const db = getDb();
  // Ensure user row exists in local SQLite on cold serverless Lambda before hydrating practice
  db.prepare(
    `INSERT OR IGNORE INTO users (id, name, email, role, second_language, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(
    profileMatch.userId,
    profileMatch.name,
    profileMatch.email,
    profileMatch.role,
    profileMatch.secondLanguage,
    profileMatch.createdAt
  );

  await hydrateAllUserPracticeFromBlob(profileMatch.userId, { force: true }).catch(() => {});

  const seededCounts = getSeededQuestionCounts();
  const activeSecondLang = profileMatch.secondLanguage === "urdu" ? "urdu" : "sanskrit";

  const subjects = db
    .prepare("SELECT id, name_en, name_hi, is_elective_pair FROM subjects ORDER BY sort_order ASC")
    .all() as Array<{ id: string; name_en: string; name_hi: string; is_elective_pair: number }>;

  const chapterRows = db
    .prepare(
      `SELECT
         c.id, c.subject_id, s.name_en as subject_name, c.section_en, c.chapter_number, c.title_en, c.title_hi,
         COALESCE(q_pub.published_count, 0) as published_count,
         COALESCE(p.is_completed, 0) as is_completed,
         COALESCE(att.answered_count, 0) as answered_count,
         COALESCE(att.correct_count, 0) as correct_count,
         COALESCE(att.retry_count, 0) as retry_count
       FROM chapters c
       JOIN subjects s ON s.id = c.subject_id
       LEFT JOIN (
         SELECT chapter_id, COUNT(*) as published_count
         FROM questions WHERE status = 'published'
         GROUP BY chapter_id
       ) q_pub ON q_pub.chapter_id = c.id
       LEFT JOIN user_chapter_progress p ON p.chapter_id = c.id AND p.user_id = ?
       LEFT JOIN (
         SELECT chapter_id,
                COUNT(*) as answered_count,
                COALESCE(SUM(CASE WHEN is_correct = 1 THEN 1 ELSE 0 END), 0) as correct_count,
                COALESCE(SUM(CASE WHEN needs_retry = 1 THEN 1 ELSE 0 END), 0) as retry_count
         FROM user_question_attempts
         WHERE user_id = ?
         GROUP BY chapter_id
       ) att ON att.chapter_id = c.id
       WHERE c.subject_id NOT IN ('sanskrit', 'urdu') OR c.subject_id = ?
       ORDER BY s.sort_order ASC, c.sort_order ASC`
    )
    .all(profileMatch.userId, profileMatch.userId, activeSecondLang) as Array<{
    id: string;
    subject_id: string;
    subject_name: string;
    section_en: string;
    chapter_number: number;
    title_en: string;
    title_hi: string;
    published_count: number;
    is_completed: number;
    answered_count: number;
    correct_count: number;
    retry_count: number;
  }>;

  const chapterBreakdown: ChapterBreakdownItem[] = chapterRows.map((c) => {
    const publishedCount = Math.max(c.published_count, seededCounts.get(c.id) ?? 0);
    const isCompleted = c.is_completed === 1;
    const status: ChapterBreakdownItem["status"] = isCompleted
      ? "completed"
      : c.answered_count > 0
      ? "in_progress"
      : "remaining";
    return {
      chapterId: c.id,
      subjectId: c.subject_id,
      subjectName: c.subject_name,
      sectionEn: c.section_en,
      chapterNumber: c.chapter_number,
      titleEn: c.title_en,
      titleHi: c.title_hi,
      publishedCount,
      answeredCount: c.answered_count,
      correctCount: c.correct_count,
      retryCount: c.retry_count,
      isCompleted,
      status,
    };
  });

  const relevantSubjects = subjects.filter(
    (s) => s.is_elective_pair === 0 || s.id === activeSecondLang
  );

  const subjectBreakdown: SubjectBreakdownItem[] = relevantSubjects.map((s) => {
    const chs = chapterBreakdown.filter((c) => c.subjectId === s.id);
    const totalChapters = chs.length;
    const completedChapters = chs.filter((c) => c.isCompleted).length;
    const remainingChapters = totalChapters - completedChapters;
    const totalPublishedMcqs = chs.reduce((acc, c) => acc + c.publishedCount, 0);
    const answeredCount = chs.reduce((acc, c) => acc + c.answeredCount, 0);
    const correctCount = chs.reduce((acc, c) => acc + c.correctCount, 0);
    const remainingMcqs = Math.max(0, totalPublishedMcqs - answeredCount);
    const accuracyPct = answeredCount > 0 ? Math.round((correctCount / answeredCount) * 100) : 0;
    const status: SubjectBreakdownItem["status"] =
      totalChapters > 0 && completedChapters === totalChapters
        ? "completed"
        : answeredCount > 0 || completedChapters > 0
        ? "in_progress"
        : "remaining";

    return {
      subjectId: s.id,
      name_en: s.name_en,
      name_hi: s.name_hi,
      totalChapters,
      completedChapters,
      remainingChapters,
      totalPublishedMcqs,
      answeredCount,
      correctCount,
      remainingMcqs,
      accuracyPct,
      status,
    };
  });

  const totalWrongRetry = chapterBreakdown.reduce((acc, c) => acc + c.retryCount, 0);
  const totalAnswered = Math.max(
    profileMatch.totalAnswered,
    chapterBreakdown.reduce((acc, c) => acc + c.answeredCount, 0)
  );
  const totalCorrect = Math.max(
    profileMatch.totalCorrect,
    chapterBreakdown.reduce((acc, c) => acc + c.correctCount, 0)
  );
  const completedChapters = Math.max(
    profileMatch.completedChapters,
    chapterBreakdown.filter((c) => c.isCompleted).length
  );
  const totalChapters = chapterBreakdown.length || profileMatch.totalChapters;

  const sessionRows = db
    .prepare(
      `SELECT ps.id, ps.chapter_id, c.title_en as chapter_title, s.name_en as subject_name,
              ps.mode, ps.total_questions, ps.correct_count, ps.wrong_count, ps.items_json, ps.completed_at
       FROM practice_sessions ps
       JOIN chapters c ON c.id = ps.chapter_id
       JOIN subjects s ON s.id = c.subject_id
       WHERE ps.user_id = ?
       ORDER BY ps.completed_at DESC
       LIMIT 15`
    )
    .all(profileMatch.userId) as Array<{
    id: string;
    chapter_id: string;
    chapter_title: string;
    subject_name: string;
    mode: string;
    total_questions: number;
    correct_count: number;
    wrong_count: number;
    items_json: string;
    completed_at: string;
  }>;

  const recentSessions: RecentSessionSummary[] = sessionRows.map((r) => {
    let items: PracticeSessionItemDetail[] = [];
    try {
      const parsed = JSON.parse(r.items_json);
      if (Array.isArray(parsed)) items = parsed;
    } catch {
      items = [];
    }
    return {
      id: r.id,
      chapterId: r.chapter_id,
      chapterTitle: r.chapter_title,
      subjectName: r.subject_name,
      mode: r.mode,
      totalQuestions: r.total_questions,
      correctCount: r.correct_count,
      wrongCount: r.wrong_count,
      completedAt: r.completed_at,
      items,
    };
  });

  const recentAttemptChapterRows = db
    .prepare(
      `SELECT DISTINCT chapter_id FROM user_question_attempts
       WHERE user_id = ? ORDER BY updated_at DESC LIMIT 15`
    )
    .all(profileMatch.userId) as Array<{ chapter_id: string }>;
  for (const r of recentAttemptChapterRows) {
    ensureQuestionsSeeded(r.chapter_id);
  }

  const attemptRows = db
    .prepare(
      `SELECT a.question_id, a.chapter_id, c.title_en as chapter_title, s.name_en as subject_name,
              q.question_en, q.options_en_json, q.correct_index, a.selected_index, a.is_correct, a.updated_at
       FROM user_question_attempts a
       JOIN questions q ON q.id = a.question_id
       JOIN chapters c ON c.id = a.chapter_id
       JOIN subjects s ON s.id = c.subject_id
       WHERE a.user_id = ?
       ORDER BY a.updated_at DESC
       LIMIT 15`
    )
    .all(profileMatch.userId) as Array<{
    question_id: string;
    chapter_id: string;
    chapter_title: string;
    subject_name: string;
    question_en: string;
    options_en_json: string;
    correct_index: number;
    selected_index: number;
    is_correct: number;
    updated_at: string;
  }>;

  const latestAttempts: LatestAttemptPreview[] = attemptRows.map((a) => ({
    questionId: a.question_id,
    chapterId: a.chapter_id,
    chapterTitle: a.chapter_title,
    subjectName: a.subject_name,
    questionEn: a.question_en,
    optionsEn: JSON.parse(a.options_en_json) as string[],
    correctIndex: a.correct_index,
    selectedIndex: a.selected_index,
    isCorrect: a.is_correct === 1,
    updatedAt: a.updated_at,
  }));

  return {
    profile: {
      ...profileMatch,
      totalChapters,
      completedChapters,
      syllabusPct: totalChapters > 0 ? Math.round((completedChapters / totalChapters) * 100) : 0,
      totalAnswered,
      totalCorrect,
      accuracyPct: totalAnswered > 0 ? Math.round((totalCorrect / totalAnswered) * 100) : 0,
      totalWrongRetry,
    },
    subjectBreakdown,
    chapterBreakdown,
    recentSessions,
    latestAttempts,
  };
}
