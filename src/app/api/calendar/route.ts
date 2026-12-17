import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getDb, getIstDateString } from "@/lib/db";
import { OFFICIAL_BSEB_2027_SCHEDULE } from "@/lib/syllabus";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = getDb();
  const scheduleRows = db
    .prepare("SELECT * FROM exam_schedule WHERE user_id = ? ORDER BY exam_date ASC")
    .all(user.id) as Array<{
    id: string;
    subject_id: string;
    subject_label_en: string;
    subject_label_hi: string;
    exam_date: string;
    shift: string;
    start_time: string;
    end_time: string;
    is_verified_official: number;
    notes: string;
  }>;

  const officialMap = new Map(OFFICIAL_BSEB_2027_SCHEDULE.map((o) => [o.subject_id, o]));
  const schedule = scheduleRows.map((row) => {
    const official = officialMap.get(row.subject_id);
    const matchesOfficialDate = official ? official.exam_date === row.exam_date : false;
    return {
      ...row,
      official_date: official?.exam_date || null,
      matches_official_date: matchesOfficialDate,
    };
  });

  // Daily Study Plan from unfinished chapters
  const activeSecondLang = user.second_language === "urdu" ? "urdu" : "sanskrit";
  const unfinished = db
    .prepare(
      `SELECT c.id, c.subject_id, c.chapter_number, c.title_en, c.title_hi,
              s.name_en as subject_name_en, s.name_hi as subject_name_hi,
              COALESCE(r.retry_count, 0) as retry_count
       FROM chapters c
       JOIN subjects s ON s.id = c.subject_id
       LEFT JOIN user_chapter_progress p ON p.chapter_id = c.id AND p.user_id = ?
       LEFT JOIN (
         SELECT chapter_id, COUNT(*) as retry_count
         FROM user_question_attempts
         WHERE user_id = ? AND needs_retry = 1
         GROUP BY chapter_id
       ) r ON r.chapter_id = c.id
       WHERE COALESCE(p.is_completed, 0) = 0
         AND (c.subject_id NOT IN ('sanskrit', 'urdu') OR c.subject_id = ?)
       ORDER BY c.subject_id, c.sort_order ASC`
    )
    .all(user.id, user.id, activeSecondLang) as Array<{
    id: string;
    subject_id: string;
    chapter_number: number;
    title_en: string;
    title_hi: string;
    subject_name_en: string;
    subject_name_hi: string;
    retry_count: number;
  }>;

  const todayIst = getIstDateString();
  const examDateBySubj = new Map(schedule.map((s) => [s.subject_id, s.exam_date]));
  if (activeSecondLang === "urdu") {
    const sanskritSlot = schedule.find((s) => s.subject_id === "sanskrit");
    if (sanskritSlot) examDateBySubj.set("urdu", sanskritSlot.exam_date);
  }

  // Sort unfinished chapters by soonest exam date, then weak chapters (retry_count > 0)
  const prioritized = [...unfinished].sort((a, b) => {
    const da = examDateBySubj.get(a.subject_id) || "2027-02-26";
    const dbDate = examDateBySubj.get(b.subject_id) || "2027-02-26";
    if (da !== dbDate) return da.localeCompare(dbDate);
    if (a.retry_count !== b.retry_count) return b.retry_count - a.retry_count;
    return a.chapter_number - b.chapter_number;
  });

  const firstExamDate = schedule[0]?.exam_date || "2027-02-17";
  const daysLeft = Math.max(
    1,
    Math.ceil((Date.parse(`${firstExamDate}T00:00:00Z`) - Date.parse(`${todayIst}T00:00:00Z`)) / 86400000)
  );
  const dailyTargetCount = Math.max(1, Math.ceil(prioritized.length / daysLeft));
  const todaysPlan = prioritized.slice(0, Math.min(4, Math.max(2, dailyTargetCount)));

  return NextResponse.json({
    schedule,
    officialReference: OFFICIAL_BSEB_2027_SCHEDULE,
    unfinishedTotal: prioritized.length,
    daysLeft,
    dailyTargetCount,
    todaysPlan,
  });
}

export async function PATCH(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json();
  const db = getDb();

  if (body.action === "reset_official") {
    db.prepare("DELETE FROM exam_schedule WHERE user_id = ?").run(user.id);
    const ins = db.prepare(`
      INSERT INTO exam_schedule (
        id, user_id, subject_id, subject_label_en, subject_label_hi,
        exam_date, shift, start_time, end_time, is_verified_official, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
    `);
    for (const slot of OFFICIAL_BSEB_2027_SCHEDULE) {
      ins.run(
        crypto.randomUUID(),
        user.id,
        slot.subject_id,
        slot.subject_label_en,
        slot.subject_label_hi,
        slot.exam_date,
        slot.shift,
        slot.start_time,
        slot.end_time,
        slot.notes
      );
    }
    return NextResponse.json({ ok: true });
  }

  const id = String(body.id ?? "");
  const examDate = String(body.exam_date ?? "");
  const shift = body.shift === "Second Shift" ? "Second Shift" : "First Shift";
  const startTime = shift === "Second Shift" ? "14:00" : "09:30";
  const endTime = shift === "Second Shift" ? "17:15" : "12:45";
  const notes = String(body.notes ?? "").slice(0, 300);

  if (!id || !/^\d{4}-\d{2}-\d{2}$/.test(examDate)) {
    return NextResponse.json({ error: "Valid exam ID and YYYY-MM-DD date required." }, { status: 400 });
  }

  db.prepare(`
    UPDATE exam_schedule
    SET exam_date = ?, shift = ?, start_time = ?, end_time = ?, notes = ?
    WHERE id = ? AND user_id = ?
  `).run(examDate, shift, startTime, endTime, notes, id, user.id);

  return NextResponse.json({ ok: true });
}
