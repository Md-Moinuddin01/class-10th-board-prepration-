import crypto from "node:crypto";
import { after, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getDb, getIstDateString } from "@/lib/db";
import { ensureQuestionsSeeded } from "@/lib/seed";
import { recordActivityFastSqlite, syncUserActivitySnapshot } from "@/lib/activity-store";
import {
  hydrateChapterPracticeFromBlob,
  PracticeSessionItemDetail,
  syncChapterPracticeToBlob,
  syncStudyDaysToBlob,
} from "@/lib/practice-store";

function readChapterHistory(userId: string, chapterId: string) {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT id, mode, total_questions, correct_count, wrong_count, items_json, completed_at
       FROM practice_sessions
       WHERE user_id = ? AND chapter_id = ?
       ORDER BY completed_at DESC
       LIMIT 50`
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

  return rows.map((r) => ({
    id: r.id,
    mode: r.mode === "retry" ? "retry" : r.mode === "set" ? "set" : "next10",
    total_questions: r.total_questions,
    correct_count: r.correct_count,
    wrong_count: r.wrong_count,
    items: JSON.parse(r.items_json) as PracticeSessionItemDetail[],
    completed_at: r.completed_at,
  }));
}

function readAnsweredQuestionHistory(userId: string, chapterId: string) {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT a.question_id, a.selected_index, a.is_correct, a.needs_retry, a.updated_at,
              q.question_en, q.question_hi, q.options_en_json, q.options_hi_json,
              q.correct_index, q.explanation_en, q.explanation_hi
       FROM user_question_attempts a
       JOIN questions q ON q.id = a.question_id
       WHERE a.user_id = ? AND a.chapter_id = ?
       ORDER BY a.updated_at DESC
       LIMIT 250`
    )
    .all(userId, chapterId) as Array<{
    question_id: string;
    selected_index: number;
    is_correct: number;
    needs_retry: number;
    updated_at: string;
    question_en: string;
    question_hi: string;
    options_en_json: string;
    options_hi_json: string;
    correct_index: number;
    explanation_en: string;
    explanation_hi: string;
  }>;

  return rows.map((r) => ({
    questionId: r.question_id,
    question_en: r.question_en,
    question_hi: r.question_hi,
    options_en: JSON.parse(r.options_en_json) as string[],
    options_hi: JSON.parse(r.options_hi_json) as string[],
    correct_index: r.correct_index,
    selected_index: r.selected_index,
    is_correct: r.is_correct === 1,
    needs_retry: r.needs_retry === 1,
    explanation_en: r.explanation_en,
    explanation_hi: r.explanation_hi,
    updated_at: r.updated_at,
  }));
}

function readCompactAttempts(userId: string, chapterId: string) {
  const db = getDb();
  return (
    db
      .prepare(
        `SELECT question_id, selected_index, is_correct, updated_at
         FROM user_question_attempts
         WHERE user_id = ? AND chapter_id = ?
         ORDER BY updated_at DESC
         LIMIT 250`
      )
      .all(userId, chapterId) as Array<{
      question_id: string;
      selected_index: number;
      is_correct: number;
      updated_at: string;
    }>
  ).map((a) => ({
    questionId: a.question_id,
    selectedIndex: a.selected_index,
    isCorrect: a.is_correct === 1,
    updatedAt: a.updated_at,
  }));
}

function readChapterSets(userId: string, chapterId: string) {
  const db = getDb();
  const allRows = db
    .prepare(
      `SELECT q.id, a.is_correct
       FROM questions q
       LEFT JOIN user_question_attempts a ON a.question_id = q.id AND a.user_id = ?
       WHERE q.chapter_id = ? AND q.status = 'published'
       ORDER BY q.id ASC`
    )
    .all(userId, chapterId) as Array<{ id: string; is_correct: number | null }>;

  const sets: Array<{
    setNumber: number;
    total: number;
    answered: number;
    correct: number;
  }> = [];

  for (let i = 0; i < allRows.length; i += 10) {
    const slice = allRows.slice(i, i + 10);
    sets.push({
      setNumber: Math.floor(i / 10) + 1,
      total: slice.length,
      answered: slice.filter((r) => r.is_correct !== null).length,
      correct: slice.filter((r) => r.is_correct === 1).length,
    });
  }
  return sets;
}

export async function GET(
  req: Request,
  context: { params: Promise<{ chapterId: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { chapterId } = await context.params;
  ensureQuestionsSeeded(chapterId);
  await hydrateChapterPracticeFromBlob(user.id, chapterId, { force: true }).catch(() => {});

  const url = new URL(req.url);
  const mode = url.searchParams.get("mode") || "next10"; // next10 | retry | history | set
  const setParam = Number(url.searchParams.get("set") || "0");

  const db = getDb();
  const rawChapter = db
    .prepare(
      `SELECT c.*, s.name_en as subject_name_en, s.name_hi as subject_name_hi
       FROM chapters c
       JOIN subjects s ON s.id = c.subject_id
       WHERE c.id = ?`
    )
    .get(chapterId) as
    | {
        id: string;
        subject_id: string;
        section_en: string;
        section_hi: string;
        chapter_number: number;
        title_en: string;
        title_hi: string;
        target_mcq_count: number;
        subject_name_en: string;
        subject_name_hi: string;
      }
    | undefined;

  if (!rawChapter) {
    return NextResponse.json({ error: "Chapter not found" }, { status: 404 });
  }
  const chapter = { ...rawChapter };

  const totalPublished = (
    db
      .prepare("SELECT COUNT(*) as c FROM questions WHERE chapter_id = ? AND status = 'published'")
      .get(chapterId) as { c: number }
  ).c;

  const statsRow = db
    .prepare(
      `SELECT
         COUNT(*) as answered_count,
         COALESCE(SUM(CASE WHEN is_correct = 1 THEN 1 ELSE 0 END), 0) as correct_count,
         COALESCE(SUM(CASE WHEN needs_retry = 1 THEN 1 ELSE 0 END), 0) as retry_count
       FROM user_question_attempts
       WHERE user_id = ? AND chapter_id = ?`
    )
    .get(user.id, chapterId) as {
    answered_count: number;
    correct_count: number;
    retry_count: number;
  };

  const chapterProgress = db
    .prepare("SELECT is_completed FROM user_chapter_progress WHERE user_id = ? AND chapter_id = ?")
    .get(user.id, chapterId) as { is_completed: number } | undefined;

  let rows: Array<{
    id: string;
    question_en: string;
    question_hi: string;
    options_en_json: string;
    options_hi_json: string;
    correct_index: number;
    explanation_en: string;
    explanation_hi: string;
    batch_id: string | null;
    selected_index: number | null;
    is_correct: number | null;
    needs_retry: number | null;
  }> = [];

  if (mode === "retry") {
    rows = db
      .prepare(
        `SELECT q.id, q.question_en, q.question_hi, q.options_en_json, q.options_hi_json,
                q.correct_index, q.explanation_en, q.explanation_hi, q.batch_id,
                a.selected_index, a.is_correct, a.needs_retry
         FROM questions q
         JOIN user_question_attempts a ON a.question_id = q.id AND a.user_id = ?
         WHERE q.chapter_id = ? AND q.status = 'published' AND a.needs_retry = 1
         ORDER BY a.updated_at ASC
         LIMIT 10`
      )
      .all(user.id, chapterId) as typeof rows;
  } else if (mode === "history") {
    rows = [];
  } else if (setParam > 0) {
    const offset = (setParam - 1) * 10;
    rows = db
      .prepare(
        `SELECT q.id, q.question_en, q.question_hi, q.options_en_json, q.options_hi_json,
                q.correct_index, q.explanation_en, q.explanation_hi, q.batch_id,
                a.selected_index, a.is_correct, a.needs_retry
         FROM questions q
         LEFT JOIN user_question_attempts a ON a.question_id = q.id AND a.user_id = ?
         WHERE q.chapter_id = ? AND q.status = 'published'
         ORDER BY q.id ASC
         LIMIT 10 OFFSET ?`
      )
      .all(user.id, chapterId, offset) as typeof rows;
  } else {
    // next10: STRICTLY unattempted published questions only — never repeat completed questions on reload!
    rows = db
      .prepare(
        `SELECT q.id, q.question_en, q.question_hi, q.options_en_json, q.options_hi_json,
                q.correct_index, q.explanation_en, q.explanation_hi, q.batch_id,
                a.selected_index, a.is_correct, a.needs_retry
         FROM questions q
         LEFT JOIN user_question_attempts a ON a.question_id = q.id AND a.user_id = ?
         WHERE q.chapter_id = ? AND q.status = 'published' AND a.question_id IS NULL
         ORDER BY q.id ASC
         LIMIT 10`
      )
      .all(user.id, chapterId) as typeof rows;
  }

  const questions = rows.map((r) => ({
    id: r.id,
    question_en: r.question_en,
    question_hi: r.question_hi,
    options_en: JSON.parse(r.options_en_json) as string[],
    options_hi: JSON.parse(r.options_hi_json) as string[],
    correct_index: r.correct_index,
    explanation_en: r.explanation_en,
    explanation_hi: r.explanation_hi,
    previous_selected: r.selected_index,
    previous_is_correct: r.is_correct,
    needs_retry: r.needs_retry === 1,
  }));

  const history = readChapterHistory(user.id, chapterId);
  const answeredHistory = readAnsweredQuestionHistory(user.id, chapterId);
  const sets = totalPublished > 0 ? readChapterSets(user.id, chapterId) : [];
  const compactAttempts = readCompactAttempts(user.id, chapterId);

  return NextResponse.json({
    chapter,
    stats: {
      total_published: totalPublished,
      target_mcq_count: chapter.target_mcq_count,
      answered_count: statsRow.answered_count,
      correct_count: statsRow.correct_count,
      retry_count: statsRow.retry_count,
      is_completed: chapterProgress?.is_completed === 1,
      all_completed: totalPublished > 0 && statsRow.answered_count >= totalPublished,
    },
    questions,
    sets,
    history,
    answeredHistory,
    compactAttempts,
  });
}

export async function POST(
  req: Request,
  context: { params: Promise<{ chapterId: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { chapterId } = await context.params;
  ensureQuestionsSeeded(chapterId);
  await hydrateChapterPracticeFromBlob(user.id, chapterId).catch(() => {});

  const body = await req.json();
  const db = getDb();

  if (body.action === "toggle_complete") {
    const isCompleted = body.is_completed ? 1 : 0;
    const now = new Date().toISOString();
    const existing = db
      .prepare("SELECT answered_count, correct_count FROM user_chapter_progress WHERE user_id = ? AND chapter_id = ?")
      .get(user.id, chapterId) as { answered_count: number; correct_count: number } | undefined;

    if (existing) {
      db.prepare(
        "UPDATE user_chapter_progress SET is_completed = ?, last_practiced_at = ? WHERE user_id = ? AND chapter_id = ?"
      ).run(isCompleted, now, user.id, chapterId);
    } else {
      db.prepare(
        "INSERT INTO user_chapter_progress (user_id, chapter_id, is_completed, answered_count, correct_count, last_practiced_at) VALUES (?, ?, ?, 0, 0, ?)"
      ).run(user.id, chapterId, isCompleted, now);
    }
    await syncChapterPracticeToBlob(user.id, chapterId).catch(() => {});
    after(async () => {
      await syncUserActivitySnapshot(user.id).catch(() => {});
    });
    return NextResponse.json({ ok: true, is_completed: isCompleted === 1 });
  }

  if (body.action === "reset_progress") {
    db.prepare("DELETE FROM user_question_attempts WHERE user_id = ? AND chapter_id = ?").run(
      user.id,
      chapterId
    );
    db.prepare("DELETE FROM user_chapter_progress WHERE user_id = ? AND chapter_id = ?").run(
      user.id,
      chapterId
    );
    // Await blob reset BEFORE responding so immediate reload/next10 never reads stale attempts
    await syncChapterPracticeToBlob(user.id, chapterId, { isReset: true }).catch(() => {});
    after(async () => {
      await syncUserActivitySnapshot(user.id).catch(() => {});
    });
    return NextResponse.json({ ok: true });
  }

  if (body.action === "complete_session") {
    const sessionId = String(body.sessionId || crypto.randomUUID()).slice(0, 80);
    const mode = body.mode === "retry" ? "retry" : body.mode === "set" ? "set" : "next10";
    const rawItems = Array.isArray(body.items) ? (body.items as PracticeSessionItemDetail[]) : [];
    if (rawItems.length === 0) {
      return NextResponse.json({ error: "Session items required" }, { status: 400 });
    }
    const cleanItems = rawItems.slice(0, 20).map((it) => ({
      questionId: String(it.questionId),
      question_en: String(it.question_en),
      question_hi: String(it.question_hi),
      options_en: Array.isArray(it.options_en) ? it.options_en.map(String) : [],
      options_hi: Array.isArray(it.options_hi) ? it.options_hi.map(String) : [],
      correct_index: Number(it.correct_index),
      selected_index: Number(it.selected_index),
      is_correct: Boolean(it.is_correct),
      explanation_en: String(it.explanation_en || ""),
      explanation_hi: String(it.explanation_hi || ""),
    }));
    const correctCount = cleanItems.filter((i) => i.is_correct).length;
    const wrongCount = cleanItems.length - correctCount;
    const now = new Date().toISOString();

    db.prepare(`
      INSERT OR IGNORE INTO practice_sessions (
        id, user_id, chapter_id, mode, total_questions, correct_count, wrong_count, items_json, completed_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      sessionId,
      user.id,
      chapterId,
      mode,
      cleanItems.length,
      correctCount,
      wrongCount,
      JSON.stringify(cleanItems),
      now
    );

    await syncChapterPracticeToBlob(user.id, chapterId).catch(() => {});
    const history = readChapterHistory(user.id, chapterId);
    const answeredHistory = readAnsweredQuestionHistory(user.id, chapterId);
    const sets = readChapterSets(user.id, chapterId);
    const compactAttempts = readCompactAttempts(user.id, chapterId);
    return NextResponse.json({ ok: true, history, answeredHistory, sets, compactAttempts });
  }

  const questionId = String(body.questionId ?? "");
  const selectedIndex = Number(body.selectedIndex);
  if (!questionId || Number.isNaN(selectedIndex) || selectedIndex < 0 || selectedIndex > 3) {
    return NextResponse.json({ error: "Invalid answer payload" }, { status: 400 });
  }

  const q = db
    .prepare(
      "SELECT id, correct_index, explanation_en, explanation_hi FROM questions WHERE id = ? AND chapter_id = ? AND status = 'published'"
    )
    .get(questionId, chapterId) as
    | { id: string; correct_index: number; explanation_en: string; explanation_hi: string }
    | undefined;

  if (!q) {
    return NextResponse.json({ error: "Question not found" }, { status: 404 });
  }

  const isCorrect = selectedIndex === q.correct_index ? 1 : 0;
  const needsRetry = isCorrect ? 0 : 1;
  const now = new Date().toISOString();
  const todayIst = getIstDateString();

  db.prepare(`
    INSERT INTO user_question_attempts (user_id, question_id, chapter_id, selected_index, is_correct, attempts_count, needs_retry, updated_at)
    VALUES (?, ?, ?, ?, ?, 1, ?, ?)
    ON CONFLICT(user_id, question_id) DO UPDATE SET
      selected_index = excluded.selected_index,
      is_correct = excluded.is_correct,
      attempts_count = user_question_attempts.attempts_count + 1,
      needs_retry = excluded.needs_retry,
      updated_at = excluded.updated_at
  `).run(user.id, questionId, chapterId, selectedIndex, isCorrect, needsRetry, now);

  const agg = db
    .prepare(
      `SELECT
         COUNT(*) as answered_count,
         COALESCE(SUM(CASE WHEN is_correct = 1 THEN 1 ELSE 0 END), 0) as correct_count,
         COALESCE(SUM(CASE WHEN needs_retry = 1 THEN 1 ELSE 0 END), 0) as retry_count
       FROM user_question_attempts
       WHERE user_id = ? AND chapter_id = ?`
    )
    .get(user.id, chapterId) as {
    answered_count: number;
    correct_count: number;
    retry_count: number;
  };

  const totalPublished = (
    db
      .prepare("SELECT COUNT(*) as c FROM questions WHERE chapter_id = ? AND status = 'published'")
      .get(chapterId) as { c: number }
  ).c;

  const autoComplete =
    totalPublished > 0 && agg.answered_count >= totalPublished && agg.retry_count === 0 ? 1 : 0;

  db.prepare(`
    INSERT INTO user_chapter_progress (user_id, chapter_id, is_completed, answered_count, correct_count, last_practiced_at)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id, chapter_id) DO UPDATE SET
      answered_count = excluded.answered_count,
      correct_count = excluded.correct_count,
      last_practiced_at = excluded.last_practiced_at,
      is_completed = MAX(user_chapter_progress.is_completed, excluded.is_completed)
  `).run(user.id, chapterId, autoComplete, agg.answered_count, agg.correct_count, now);

  db.prepare(`
    INSERT INTO study_activity_days (user_id, study_date, questions_answered)
    VALUES (?, ?, 1)
    ON CONFLICT(user_id, study_date) DO UPDATE SET
      questions_answered = study_activity_days.questions_answered + 1
  `).run(user.id, todayIst);

  recordActivityFastSqlite(user.id, {});

  after(async () => {
    await Promise.all([
      syncChapterPracticeToBlob(user.id, chapterId).catch(() => {}),
      syncStudyDaysToBlob(user.id).catch(() => {}),
      syncUserActivitySnapshot(user.id, { alreadyRecordedLocally: true }).catch(() => {}),
    ]);
  });

  const compactAttempts = readCompactAttempts(user.id, chapterId);
  const answeredHistory = readAnsweredQuestionHistory(user.id, chapterId);

  return NextResponse.json({
    is_correct: isCorrect === 1,
    correct_index: q.correct_index,
    explanation_en: q.explanation_en,
    explanation_hi: q.explanation_hi,
    stats: {
      total_published: totalPublished,
      answered_count: agg.answered_count,
      correct_count: agg.correct_count,
      retry_count: agg.retry_count,
      all_completed: totalPublished > 0 && agg.answered_count >= totalPublished,
    },
    compactAttempts,
    answeredHistory,
  });
}
