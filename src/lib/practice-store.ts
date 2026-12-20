import { get, list, put } from "@vercel/blob";
import { getDb } from "./db";

const PRACTICE_PREFIX = "practice/users/";

export interface PracticeAttemptRecord {
  questionId: string;
  selectedIndex: number;
  isCorrect: number;
  attemptsCount: number;
  needsRetry: number;
  updatedAt: string;
}

export interface PracticeSessionItemDetail {
  questionId: string;
  question_en: string;
  question_hi: string;
  options_en: string[];
  options_hi: string[];
  correct_index: number;
  selected_index: number;
  is_correct: boolean;
  explanation_en: string;
  explanation_hi: string;
}

export interface PracticeSessionRecord {
  id: string;
  mode: "next10" | "retry";
  total_questions: number;
  correct_count: number;
  wrong_count: number;
  items: PracticeSessionItemDetail[];
  completed_at: string;
}

interface ChapterPracticeBlob {
  userId: string;
  chapterId: string;
  isCompleted: boolean;
  attempts: PracticeAttemptRecord[];
  sessions: PracticeSessionRecord[];
  updatedAt: string;
}

declare global {
  // eslint-disable-next-line no-var
  var __jauharPracticeHydrated: Set<string> | undefined;
  // eslint-disable-next-line no-var
  var __jauharAllPracticeHydratedUsers: Set<string> | undefined;
}

function isBlobEnabled(): boolean {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN);
}

function chapterBlobPath(userId: string, chapterId: string): string {
  return `${PRACTICE_PREFIX}${encodeURIComponent(userId)}/${encodeURIComponent(chapterId)}.json`;
}

function hydratedKey(userId: string, chapterId: string): string {
  return `${userId}::${chapterId}`;
}

async function readBlobChapter(userId: string, chapterId: string): Promise<ChapterPracticeBlob | null> {
  if (!isBlobEnabled()) return null;
  try {
    const res = await get(chapterBlobPath(userId, chapterId), { access: "private" });
    if (!res || res.statusCode !== 200 || !res.stream) return null;
    const text = await new Response(res.stream).text();
    return JSON.parse(text) as ChapterPracticeBlob;
  } catch {
    return null;
  }
}

function applyBlobToSqlite(userId: string, chapterId: string, data: ChapterPracticeBlob): void {
  const db = getDb();

  const upsertAttempt = db.prepare(`
    INSERT INTO user_question_attempts (user_id, question_id, chapter_id, selected_index, is_correct, attempts_count, needs_retry, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id, question_id) DO UPDATE SET
      selected_index = CASE WHEN excluded.updated_at > user_question_attempts.updated_at THEN excluded.selected_index ELSE user_question_attempts.selected_index END,
      is_correct = CASE WHEN excluded.updated_at > user_question_attempts.updated_at THEN excluded.is_correct ELSE user_question_attempts.is_correct END,
      attempts_count = MAX(user_question_attempts.attempts_count, excluded.attempts_count),
      needs_retry = CASE WHEN excluded.updated_at > user_question_attempts.updated_at THEN excluded.needs_retry ELSE user_question_attempts.needs_retry END,
      updated_at = MAX(user_question_attempts.updated_at, excluded.updated_at)
  `);

  const insertSession = db.prepare(`
    INSERT OR IGNORE INTO practice_sessions (
      id, user_id, chapter_id, mode, total_questions, correct_count, wrong_count, items_json, completed_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  db.exec("BEGIN");
  try {
    for (const a of data.attempts || []) {
      const qExists = db
        .prepare("SELECT 1 FROM questions WHERE id = ? AND chapter_id = ?")
        .get(a.questionId, chapterId);
      if (!qExists) continue;
      upsertAttempt.run(
        userId,
        a.questionId,
        chapterId,
        a.selectedIndex,
        a.isCorrect ? 1 : 0,
        a.attemptsCount || 1,
        a.needsRetry ? 1 : 0,
        a.updatedAt
      );
    }

    for (const s of data.sessions || []) {
      insertSession.run(
        s.id,
        userId,
        chapterId,
        s.mode || "next10",
        s.total_questions,
        s.correct_count,
        s.wrong_count,
        JSON.stringify(s.items || []),
        s.completed_at
      );
    }

    const agg = db
      .prepare(
        `SELECT COUNT(*) as answered_count, COALESCE(SUM(CASE WHEN is_correct = 1 THEN 1 ELSE 0 END), 0) as correct_count
         FROM user_question_attempts WHERE user_id = ? AND chapter_id = ?`
      )
      .get(userId, chapterId) as { answered_count: number; correct_count: number };

    db.prepare(`
      INSERT INTO user_chapter_progress (user_id, chapter_id, is_completed, answered_count, correct_count, last_practiced_at)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(user_id, chapter_id) DO UPDATE SET
        answered_count = excluded.answered_count,
        correct_count = excluded.correct_count,
        is_completed = MAX(user_chapter_progress.is_completed, excluded.is_completed),
        last_practiced_at = COALESCE(user_chapter_progress.last_practiced_at, excluded.last_practiced_at)
    `).run(userId, chapterId, data.isCompleted ? 1 : 0, agg.answered_count, agg.correct_count, data.updatedAt);

    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

export async function hydrateChapterPracticeFromBlob(userId: string, chapterId: string): Promise<void> {
  if (!isBlobEnabled()) return;
  if (!globalThis.__jauharPracticeHydrated) {
    globalThis.__jauharPracticeHydrated = new Set();
  }
  const key = hydratedKey(userId, chapterId);
  if (globalThis.__jauharPracticeHydrated.has(key)) return;

  const blob = await readBlobChapter(userId, chapterId);
  if (blob) {
    applyBlobToSqlite(userId, chapterId, blob);
  }
  globalThis.__jauharPracticeHydrated.add(key);
}

export async function hydrateAllUserPracticeFromBlob(userId: string): Promise<void> {
  if (!isBlobEnabled()) return;
  if (!globalThis.__jauharAllPracticeHydratedUsers) {
    globalThis.__jauharAllPracticeHydratedUsers = new Set();
  }
  if (globalThis.__jauharAllPracticeHydratedUsers.has(userId)) return;

  const prefix = `${PRACTICE_PREFIX}${encodeURIComponent(userId)}/`;
  let cursor: string | undefined;
  const blobs: Array<{ pathname: string }> = [];
  do {
    const page = await list({ prefix, cursor });
    blobs.push(...page.blobs);
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);

  await Promise.all(
    blobs.map(async (b) => {
      try {
        const res = await get(b.pathname, { access: "private" });
        if (!res || res.statusCode !== 200 || !res.stream) return;
        const parsed = JSON.parse(await new Response(res.stream).text()) as ChapterPracticeBlob;
        if (parsed?.chapterId) {
          applyBlobToSqlite(userId, parsed.chapterId, parsed);
          if (!globalThis.__jauharPracticeHydrated) {
            globalThis.__jauharPracticeHydrated = new Set();
          }
          globalThis.__jauharPracticeHydrated.add(hydratedKey(userId, parsed.chapterId));
        }
      } catch {
        // skip unreadable blob
      }
    })
  );

  globalThis.__jauharAllPracticeHydratedUsers.add(userId);
}

export async function syncChapterPracticeToBlob(
  userId: string,
  chapterId: string,
  opts?: { isReset?: boolean }
): Promise<void> {
  if (!isBlobEnabled()) return;

  if (!opts?.isReset) {
    await hydrateChapterPracticeFromBlob(userId, chapterId);
  }

  const db = getDb();
  const attemptsRows = db
    .prepare(
      `SELECT question_id, selected_index, is_correct, attempts_count, needs_retry, updated_at
       FROM user_question_attempts WHERE user_id = ? AND chapter_id = ?`
    )
    .all(userId, chapterId) as Array<{
    question_id: string;
    selected_index: number;
    is_correct: number;
    attempts_count: number;
    needs_retry: number;
    updated_at: string;
  }>;

  const sessionRows = db
    .prepare(
      `SELECT id, mode, total_questions, correct_count, wrong_count, items_json, completed_at
       FROM practice_sessions WHERE user_id = ? AND chapter_id = ?
       ORDER BY completed_at DESC LIMIT 100`
    )
    .all(userId, chapterId) as Array<{
    id: string;
    mode: string;
    total_questions: number;
    correct_count: number;
    wrong_count: number;
    items_json: string;
    completed_at: string;
  }>;

  const progRow = db
    .prepare("SELECT is_completed FROM user_chapter_progress WHERE user_id = ? AND chapter_id = ?")
    .get(userId, chapterId) as { is_completed: number } | undefined;

  const payload: ChapterPracticeBlob = {
    userId,
    chapterId,
    isCompleted: progRow?.is_completed === 1,
    attempts: attemptsRows.map((a) => ({
      questionId: a.question_id,
      selectedIndex: a.selected_index,
      isCorrect: a.is_correct,
      attemptsCount: a.attempts_count,
      needsRetry: a.needs_retry,
      updatedAt: a.updated_at,
    })),
    sessions: sessionRows.map((s) => ({
      id: s.id,
      mode: s.mode === "retry" ? "retry" : "next10",
      total_questions: s.total_questions,
      correct_count: s.correct_count,
      wrong_count: s.wrong_count,
      items: JSON.parse(s.items_json) as PracticeSessionItemDetail[],
      completed_at: s.completed_at,
    })),
    updatedAt: new Date().toISOString(),
  };

  await put(chapterBlobPath(userId, chapterId), JSON.stringify(payload), {
    access: "private",
    allowOverwrite: true,
    contentType: "application/json",
  });
}
