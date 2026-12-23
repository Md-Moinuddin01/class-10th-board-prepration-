import { after, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { ensureCoreSeeded, ensureQuestionsSeeded } from "@/lib/seed";
import { recordActivityFastSqlite, syncUserActivitySnapshot } from "@/lib/activity-store";
import { syncChapterPracticeToBlob, syncStudyDaysToBlob } from "@/lib/practice-store";

interface IncomingAttempt {
  questionId: string;
  selectedIndex: number;
  updatedAt?: string;
}

interface IncomingSession {
  id: string;
  mode?: string;
  total_questions?: number;
  correct_count?: number;
  wrong_count?: number;
  items?: unknown[];
  completed_at?: string;
}

interface IncomingChapterRestore {
  chapterId: string;
  isCompleted?: boolean;
  attempts?: IncomingAttempt[];
  sessions?: IncomingSession[];
}

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  ensureCoreSeeded();
  const body = await req.json().catch(() => ({}));
  const db = getDb();
  const now = new Date().toISOString();

  let restoredAttempts = 0;
  let restoredChapters = 0;
  const touchedChapters = new Set<string>();

  const chapters = Array.isArray(body.chapters) ? (body.chapters as IncomingChapterRestore[]) : [];
  for (const ch of chapters.slice(0, 130)) {
    const chapterId = String(ch?.chapterId || "").trim();
    if (!chapterId) continue;

    ensureQuestionsSeeded(chapterId);
    const chExists = db.prepare("SELECT 1 FROM chapters WHERE id = ?").get(chapterId);
    if (!chExists) continue;

    const attempts = Array.isArray(ch.attempts) ? ch.attempts.slice(0, 250) : [];
    const sessions = Array.isArray(ch.sessions) ? ch.sessions.slice(0, 100) : [];

    db.exec("BEGIN");
    try {
      const insertAttempt = db.prepare(`
        INSERT INTO user_question_attempts (user_id, question_id, chapter_id, selected_index, is_correct, attempts_count, needs_retry, updated_at)
        VALUES (?, ?, ?, ?, ?, 1, ?, ?)
        ON CONFLICT(user_id, question_id) DO UPDATE SET
          selected_index = CASE WHEN excluded.updated_at > user_question_attempts.updated_at THEN excluded.selected_index ELSE user_question_attempts.selected_index END,
          is_correct = CASE WHEN excluded.updated_at > user_question_attempts.updated_at THEN excluded.is_correct ELSE user_question_attempts.is_correct END,
          needs_retry = CASE WHEN excluded.updated_at > user_question_attempts.updated_at THEN excluded.needs_retry ELSE user_question_attempts.needs_retry END,
          updated_at = MAX(user_question_attempts.updated_at, excluded.updated_at)
      `);

      for (const a of attempts) {
        const qId = String(a?.questionId || "");
        const sel = Number(a?.selectedIndex);
        if (!qId || Number.isNaN(sel) || sel < 0 || sel > 3) continue;
        const qRow = db
          .prepare("SELECT correct_index FROM questions WHERE id = ? AND chapter_id = ?")
          .get(qId, chapterId) as { correct_index: number } | undefined;
        if (!qRow) continue;

        const isCorrect = sel === qRow.correct_index ? 1 : 0;
        const needsRetry = isCorrect ? 0 : 1;
        const updatedAt = typeof a.updatedAt === "string" && a.updatedAt ? a.updatedAt : now;
        const res = insertAttempt.run(user.id, qId, chapterId, sel, isCorrect, needsRetry, updatedAt);
        if (res.changes > 0) restoredAttempts++;
      }

      const insertSession = db.prepare(`
        INSERT OR IGNORE INTO practice_sessions (
          id, user_id, chapter_id, mode, total_questions, correct_count, wrong_count, items_json, completed_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const s of sessions) {
        if (!s?.id || !Array.isArray(s.items)) continue;
        const mode = s.mode === "retry" ? "retry" : s.mode === "set" ? "set" : "next10";
        insertSession.run(
          String(s.id).slice(0, 80),
          user.id,
          chapterId,
          mode,
          Number(s.total_questions) || s.items.length,
          Number(s.correct_count) || 0,
          Number(s.wrong_count) || 0,
          JSON.stringify(s.items),
          typeof s.completed_at === "string" && s.completed_at ? s.completed_at : now
        );
      }

      const agg = db
        .prepare(
          `SELECT COUNT(*) as answered_count, COALESCE(SUM(CASE WHEN is_correct = 1 THEN 1 ELSE 0 END), 0) as correct_count
           FROM user_question_attempts WHERE user_id = ? AND chapter_id = ?`
        )
        .get(user.id, chapterId) as { answered_count: number; correct_count: number };

      if (agg.answered_count > 0 || ch.isCompleted) {
        db.prepare(`
          INSERT INTO user_chapter_progress (user_id, chapter_id, is_completed, answered_count, correct_count, last_practiced_at)
          VALUES (?, ?, ?, ?, ?, ?)
          ON CONFLICT(user_id, chapter_id) DO UPDATE SET
            answered_count = excluded.answered_count,
            correct_count = excluded.correct_count,
            is_completed = MAX(user_chapter_progress.is_completed, excluded.is_completed),
            last_practiced_at = COALESCE(user_chapter_progress.last_practiced_at, excluded.last_practiced_at)
        `).run(user.id, chapterId, ch.isCompleted ? 1 : 0, agg.answered_count, agg.correct_count, now);
        touchedChapters.add(chapterId);
        restoredChapters++;
      }

      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }
  }

  const studyDates = Array.isArray(body.studyDates)
    ? (body.studyDates as Array<{ studyDate: string; questionsAnswered: number }>)
    : [];
  if (studyDates.length > 0) {
    const upsertDay = db.prepare(`
      INSERT INTO study_activity_days (user_id, study_date, questions_answered)
      VALUES (?, ?, ?)
      ON CONFLICT(user_id, study_date) DO UPDATE SET
        questions_answered = MAX(study_activity_days.questions_answered, excluded.questions_answered)
    `);
    for (const d of studyDates.slice(0, 365)) {
      if (d?.studyDate && /^\d{4}-\d{2}-\d{2}$/.test(d.studyDate)) {
        upsertDay.run(user.id, d.studyDate, Math.max(0, Number(d.questionsAnswered) || 0));
      }
    }
  }

  const lastTab = typeof body.lastTab === "string" ? body.lastTab.slice(0, 30) : undefined;
  const lastChapterId =
    body.lastChapterId === null
      ? null
      : typeof body.lastChapterId === "string"
      ? body.lastChapterId.slice(0, 100)
      : undefined;

  const timing = body.timing as
    | { activeSeconds?: number; openCount?: number; openTimestamps?: string[] }
    | undefined;
  if (timing) {
    const row = db
      .prepare(
        "SELECT COALESCE(active_seconds, 0) as active_seconds, COALESCE(active_minutes, 0) as active_minutes, COALESCE(open_count, 0) as open_count, COALESCE(open_timestamps_json, '[]') as open_timestamps_json FROM users WHERE id = ?"
      )
      .get(user.id) as
      | { active_seconds: number; active_minutes: number; open_count: number; open_timestamps_json: string }
      | undefined;

    if (row) {
      const mergedSec = Math.max(
        row.active_seconds,
        row.active_minutes * 60,
        Math.max(0, Number(timing.activeSeconds) || 0)
      );
      let existingTs: string[] = [];
      try {
        const parsed = JSON.parse(row.open_timestamps_json || "[]");
        if (Array.isArray(parsed)) existingTs = parsed;
      } catch {
        existingTs = [];
      }
      const incomingTs = Array.isArray(timing.openTimestamps)
        ? timing.openTimestamps.filter((x) => typeof x === "string")
        : [];
      const mergedTs = Array.from(new Set([...existingTs, ...incomingTs]))
        .sort((a, b) => (a < b ? 1 : -1))
        .slice(0, 100);
      const mergedOpens = Math.max(
        row.open_count,
        Math.max(0, Number(timing.openCount) || 0),
        mergedTs.length
      );
      db.prepare(
        "UPDATE users SET active_seconds = ?, active_minutes = ?, open_count = ?, open_timestamps_json = ? WHERE id = ?"
      ).run(mergedSec, Math.floor(mergedSec / 60), mergedOpens, JSON.stringify(mergedTs), user.id);
    }
  }

  if (lastTab || lastChapterId !== undefined) {
    recordActivityFastSqlite(user.id, { lastTab, lastChapterId });
  }

  after(async () => {
    await Promise.all([
      ...Array.from(touchedChapters).map((cid) => syncChapterPracticeToBlob(user.id, cid).catch(() => {})),
      syncStudyDaysToBlob(user.id).catch(() => {}),
      syncUserActivitySnapshot(user.id, {
        lastTab,
        lastChapterId,
        alreadyRecordedLocally: true,
      }).catch(() => {}),
    ]);
  });

  return NextResponse.json({
    ok: true,
    restoredAttempts,
    restoredChapters,
  });
}
