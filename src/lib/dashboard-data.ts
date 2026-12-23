import { AuthUser } from "./auth";
import { getDb, getIstDateString } from "./db";
import { ensureCoreSeeded, getSeededQuestionCounts } from "./seed";
import { hydrateAllUserPracticeFromBlob, hydrateStudyDaysFromBlob } from "./practice-store";
import { getResumeStateForUser } from "./activity-store";

function computeStreak(dates: string[]): number {
  if (dates.length === 0) return 0;
  const dateSet = new Set(dates);
  const today = getIstDateString();
  const yesterday = getIstDateString(new Date(Date.now() - 86400000));

  const cursorStr = dateSet.has(today) ? today : dateSet.has(yesterday) ? yesterday : "";
  if (!cursorStr) return 0;

  let streak = 0;
  let cursorMs = Date.parse(`${cursorStr}T00:00:00Z`);
  while (dateSet.has(new Date(cursorMs).toISOString().slice(0, 10))) {
    streak++;
    cursorMs -= 86400000;
  }
  return streak;
}

export async function getDashboardDataForUser(user: AuthUser) {
  ensureCoreSeeded();
  const [, , resume] = await Promise.all([
    hydrateAllUserPracticeFromBlob(user.id).catch(() => {}),
    hydrateStudyDaysFromBlob(user.id).catch(() => {}),
    getResumeStateForUser(user.id).catch(() => ({})),
  ]);

  const seededCounts = getSeededQuestionCounts();

  const db = getDb();

  const rawSubjects = db
    .prepare("SELECT * FROM subjects ORDER BY sort_order ASC")
    .all() as Array<{
    id: string;
    name_en: string;
    name_hi: string;
    book_en: string;
    book_hi: string;
    sort_order: number;
    is_elective_pair: number;
  }>;
  const subjects = rawSubjects.map((s) => ({ ...s }));

  const rawChapters = db
    .prepare(
      `SELECT
         c.*,
         COALESCE(q_pub.published_count, 0) as published_count,
         COALESCE(q_draft.draft_count, 0) as draft_count,
         COALESCE(p.is_completed, 0) as is_completed,
         COALESCE(p.answered_count, 0) as answered_count,
         COALESCE(p.correct_count, 0) as correct_count,
         COALESCE(r.retry_count, 0) as retry_count
       FROM chapters c
       LEFT JOIN (
         SELECT chapter_id, COUNT(*) as published_count
         FROM questions WHERE status = 'published'
         GROUP BY chapter_id
       ) q_pub ON q_pub.chapter_id = c.id
       LEFT JOIN (
         SELECT chapter_id, COUNT(*) as draft_count
         FROM questions WHERE status != 'published'
         GROUP BY chapter_id
       ) q_draft ON q_draft.chapter_id = c.id
       LEFT JOIN user_chapter_progress p ON p.chapter_id = c.id AND p.user_id = ?
       LEFT JOIN (
         SELECT chapter_id, COUNT(*) as retry_count
         FROM user_question_attempts
         WHERE user_id = ? AND needs_retry = 1
         GROUP BY chapter_id
       ) r ON r.chapter_id = c.id
       ORDER BY c.subject_id, c.sort_order ASC`
    )
    .all(user.id, user.id) as Array<{
    id: string;
    subject_id: string;
    section_en: string;
    section_hi: string;
    chapter_number: number;
    title_en: string;
    title_hi: string;
    target_mcq_count: number;
    sort_order: number;
    published_count: number;
    draft_count: number;
    is_completed: number;
    answered_count: number;
    correct_count: number;
    retry_count: number;
  }>;
  const chapters = rawChapters.map((c) => ({
    ...c,
    published_count: Math.max(c.published_count, seededCounts.get(c.id) ?? 0),
  }));

  const activeSecondLang = user.second_language === "urdu" ? "urdu" : "sanskrit";
  const relevantChapters = chapters.filter(
    (c) => (c.subject_id !== "sanskrit" && c.subject_id !== "urdu") || c.subject_id === activeSecondLang
  );

  const totalChapters = relevantChapters.length;
  const completedChapters = relevantChapters.filter((c) => c.is_completed === 1).length;
  const totalAnswered = relevantChapters.reduce((acc, c) => acc + c.answered_count, 0);
  const totalCorrect = relevantChapters.reduce((acc, c) => acc + c.correct_count, 0);
  const accuracyPct = totalAnswered > 0 ? Math.round((totalCorrect / totalAnswered) * 100) : 0;

  const weakChapters = relevantChapters
    .filter((c) => (c.answered_count >= 5 && c.correct_count / c.answered_count < 0.7) || c.retry_count > 0)
    .sort((a, b) => {
      const accA = a.answered_count > 0 ? a.correct_count / a.answered_count : 1;
      const accB = b.answered_count > 0 ? b.correct_count / b.answered_count : 1;
      return accA - accB;
    })
    .slice(0, 5);

  const streakRows = db
    .prepare(
      "SELECT study_date, questions_answered FROM study_activity_days WHERE user_id = ? ORDER BY study_date DESC LIMIT 365"
    )
    .all(user.id) as Array<{ study_date: string; questions_answered: number }>;
  const studyStreak = computeStreak(streakRows.map((r) => r.study_date));
  const studyDates = streakRows.map((r) => ({
    studyDate: r.study_date,
    questionsAnswered: r.questions_answered,
  }));

  const userTimingRow = db
    .prepare(
      "SELECT COALESCE(active_seconds, 0) as active_seconds, COALESCE(active_minutes, 0) as active_minutes, COALESCE(open_count, 0) as open_count, COALESCE(open_timestamps_json, '[]') as open_timestamps_json FROM users WHERE id = ?"
    )
    .get(user.id) as
    | { active_seconds: number; active_minutes: number; open_count: number; open_timestamps_json: string }
    | undefined;
  let openTimestamps: string[] = [];
  try {
    const parsed = JSON.parse(userTimingRow?.open_timestamps_json || "[]");
    if (Array.isArray(parsed)) openTimestamps = parsed.filter((x) => typeof x === "string").slice(0, 100);
  } catch {
    openTimestamps = [];
  }
  const timing = {
    activeSeconds: Math.max(userTimingRow?.active_seconds || 0, (userTimingRow?.active_minutes || 0) * 60),
    openCount: Math.max(userTimingRow?.open_count || 0, openTimestamps.length),
    openTimestamps,
  };

  const todayIst = getIstDateString();
  const todayStats = db
    .prepare("SELECT questions_answered FROM study_activity_days WHERE user_id = ? AND study_date = ?")
    .get(user.id, todayIst) as { questions_answered: number } | undefined;

  const firstExamRow = db
    .prepare("SELECT MIN(exam_date) as first_date FROM exam_schedule WHERE user_id = ?")
    .get(user.id) as { first_date: string | null } | undefined;
  const targetExamDate = firstExamRow?.first_date || "2027-02-17";
  const todayMs = Date.parse(`${todayIst}T00:00:00Z`);
  const targetMs = Date.parse(`${targetExamDate}T00:00:00Z`);
  const daysLeft = Math.max(0, Math.ceil((targetMs - todayMs) / 86400000));

  return {
    summary: {
      daysLeft,
      targetExamDate,
      totalChapters,
      completedChapters,
      syllabusPct: totalChapters > 0 ? Math.round((completedChapters / totalChapters) * 100) : 0,
      totalAnswered,
      totalCorrect,
      accuracyPct,
      studyStreak,
      todayQuestions: todayStats?.questions_answered ?? 0,
    },
    weakChapters,
    subjects,
    chapters,
    resume,
    timing,
    studyDates,
  };
}
