import crypto from "node:crypto";
import { getDb } from "./db";
import { BSEB_CHAPTERS, BSEB_SUBJECTS, OFFICIAL_BSEB_2027_SCHEDULE } from "./syllabus";
import mathCh1Questions from "./seed-math-ch1.json";
import bundledPapers from "./bundled-papers.json";

function mapBundledPdfSubject(slug: string): string | null {
  if (slug.startsWith("mathematics-")) return "math";
  if (slug.startsWith("science-")) return "science";
  if (slug.startsWith("social-science-")) return "social-science";
  if (slug.startsWith("english-")) return "english";
  if (slug.startsWith("hindi-")) return "hindi";
  if (slug.startsWith("sanskrit-")) return "sanskrit";
  if (slug.startsWith("urdu-")) return "urdu";
  return null;
}

function formatBundledPdfMeta(filename: string) {
  const slug = filename.replace(/^bseb-2026-/, "").replace(/\.pdf$/, "");
  const subjectId = mapBundledPdfSubject(slug);
  if (!subjectId) return null;
  const clean = slug.replace(/-2026$/, "");
  const codeMatch = clean.match(/-(\d{3})-set-([a-z0-9]+)/i);
  const code = codeMatch ? codeMatch[1] : "";
  const setLetter = codeMatch ? codeMatch[2].toUpperCase() : "";
  const shiftLabel = code.startsWith("2") ? "2nd Shift" : "1st Shift";
  const extra = clean.includes("sil-nlh")
    ? " (Non-Hindi SIL)"
    : clean.includes("-mt-")
    ? " (MT)"
    : clean.includes("-sil-")
    ? " (SIL)"
    : "";
  const shiftCol = `${shiftLabel}${extra} • Code ${code} Set-${setLetter}`;
  const subjNames: Record<string, string> = {
    math: "Mathematics",
    science: "Science",
    "social-science": "Social Science",
    english: "English",
    hindi: "Hindi",
    sanskrit: "Sanskrit",
    urdu: "Urdu",
  };
  return {
    subjectId,
    shiftCol,
    title: `BSEB Class 10 ${subjNames[subjectId]}${extra} ${code} Set-${setLetter} (2026)`,
  };
}

export function normalizeQuestionHash(text: string): string {
  const normalized = text.trim().toLowerCase().replace(/\s+/g, " ");
  return crypto.createHash("sha256").update(normalized).digest("hex");
}

export function ensureSeeded(): void {
  if (globalThis.__jauharSeeded) return;
  const db = getDb();

  const subjectCount = (db.prepare("SELECT COUNT(*) as c FROM subjects").get() as { c: number }).c;
  if (subjectCount === 0) {
    const insertSubject = db.prepare(`
      INSERT INTO subjects (id, name_en, name_hi, book_en, book_hi, sort_order, is_elective_pair)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    for (const s of BSEB_SUBJECTS) {
      insertSubject.run(s.id, s.name_en, s.name_hi, s.book_en, s.book_hi, s.sort_order, s.is_elective_pair ?? 0);
    }
  }

  const chapterCount = (db.prepare("SELECT COUNT(*) as c FROM chapters").get() as { c: number }).c;
  if (chapterCount === 0) {
    const insertChapter = db.prepare(`
      INSERT INTO chapters (id, subject_id, section_en, section_hi, chapter_number, title_en, title_hi, target_mcq_count, sort_order)
      VALUES (?, ?, ?, ?, ?, ?, ?, 200, ?)
    `);
    for (const ch of BSEB_CHAPTERS) {
      insertChapter.run(
        ch.id,
        ch.subject_id,
        ch.section_en,
        ch.section_hi,
        ch.chapter_number,
        ch.title_en,
        ch.title_hi,
        ch.sort_order
      );
    }
  }

  const mathCh1Count = (
    db.prepare("SELECT COUNT(*) as c FROM questions WHERE chapter_id = ?").get("math-core-ch-1") as { c: number }
  ).c;

  if (mathCh1Count === 0) {
    const now = new Date().toISOString();
    const insertBatch = db.prepare(`
      INSERT INTO question_batches (id, chapter_id, batch_number, total_generated, duplicates_removed, status, checked_at, published_at, created_at)
      VALUES (?, ?, ?, ?, 0, 'published', ?, ?, ?)
    `);
    const insertQuestion = db.prepare(`
      INSERT OR IGNORE INTO questions (
        id, chapter_id, question_en, question_hi, options_en_json, options_hi_json,
        correct_index, explanation_en, explanation_hi, question_hash, batch_id, status, checked_by, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'published', 'system-verified', ?)
    `);

    const batchIds = new Map<number, string>();
    for (let b = 1; b <= 10; b++) {
      const bId = `batch-math-ch1-${b}`;
      batchIds.set(b, bId);
      insertBatch.run(bId, "math-core-ch-1", b, 20, now, now, now);
    }

    db.exec("BEGIN");
    try {
      for (let i = 0; i < mathCh1Questions.length; i++) {
        const q = mathCh1Questions[i];
        const bId = batchIds.get(q.batch_number) ?? "batch-math-ch1-1";
        insertQuestion.run(
          `q-math-ch1-${String(i + 1).padStart(3, "0")}`,
          "math-core-ch-1",
          q.question_en,
          q.question_hi,
          JSON.stringify(q.options_en),
          JSON.stringify(q.options_hi),
          q.correct_index,
          q.explanation_en,
          q.explanation_hi,
          normalizeQuestionHash(q.question_en),
          bId,
          now
        );
      }
      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }
  }

  // Seed 2014-2026 previous year paper slots (marked Not added yet until PDF uploaded)
  const paperCount = (db.prepare("SELECT COUNT(*) as c FROM papers").get() as { c: number }).c;
  if (paperCount === 0) {
    const insertPaper = db.prepare(`
      INSERT OR IGNORE INTO papers (id, subject_id, year, shift, title, file_path, is_official)
      VALUES (?, ?, ?, 'Annual', ?, NULL, 1)
    `);
    db.exec("BEGIN");
    try {
      for (const s of BSEB_SUBJECTS) {
        for (let year = 2026; year >= 2014; year--) {
          insertPaper.run(
            `paper-${s.id}-${year}`,
            s.id,
            year,
            `BSEB Class 10 ${s.name_en} Question Paper ${year}`
          );
        }
      }
      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }

    // Index bundled 2026 PDFs from static manifest
    if (bundledPapers.length > 0) {
      const upsertBundled = db.prepare(`
        INSERT INTO papers (id, subject_id, year, shift, title, file_path, file_size, original_filename, is_official, uploaded_by, uploaded_at)
        VALUES (?, ?, 2026, ?, ?, ?, ?, ?, 1, 'bundled', ?)
        ON CONFLICT(subject_id, year, shift) DO NOTHING
      `);
      const now = new Date().toISOString();
      for (const entry of bundledPapers) {
        const meta = formatBundledPdfMeta(entry.file);
        if (!meta) continue;
        upsertBundled.run(
          `paper-bundled-${entry.file.replace(/\.pdf$/, "")}`,
          meta.subjectId,
          meta.shiftCol,
          meta.title,
          entry.file,
          entry.size,
          entry.file,
          now
        );
      }
      db.prepare(`
        DELETE FROM papers
        WHERE year = 2026 AND shift = 'Annual' AND file_path IS NULL
          AND subject_id IN (SELECT DISTINCT subject_id FROM papers WHERE year = 2026 AND file_path IS NOT NULL)
      `).run();
    }
  }

  globalThis.__jauharSeeded = true;
}

export function seedUserDefaults(userId: string): void {
  const db = getDb();

  const schedCount = (
    db.prepare("SELECT COUNT(*) as c FROM exam_schedule WHERE user_id = ?").get(userId) as { c: number }
  ).c;
  if (schedCount === 0) {
    const insertSched = db.prepare(`
      INSERT INTO exam_schedule (
        id, user_id, subject_id, subject_label_en, subject_label_hi,
        exam_date, shift, start_time, end_time, is_verified_official, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
    `);
    for (const slot of OFFICIAL_BSEB_2027_SCHEDULE) {
      insertSched.run(
        crypto.randomUUID(),
        userId,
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
  }

  db.prepare(`
    INSERT OR IGNORE INTO reminder_settings (user_id, enabled, start_hour, end_hour, interval_minutes, timezone)
    VALUES (?, 1, 6, 22, 60, 'Asia/Kolkata')
  `).run(userId);
}
