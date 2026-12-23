import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { getDb } from "./db";
import { BSEB_CHAPTERS, BSEB_SUBJECTS, OFFICIAL_BSEB_2027_SCHEDULE } from "./syllabus";
import bundledPapers from "./bundled-papers.json";

type SeedQuestionEntry = {
  question_en: string;
  question_hi: string;
  options_en: string[];
  options_hi: string[];
  correct_index: number;
  explanation_en: string;
  explanation_hi: string;
  batch_number: number;
};

type BundledPaperEntry = {
  file: string;
  size: number;
  year: number;
  subjectId: string;
  shiftCol: string;
  title: string;
};

const SEEDED_CHAPTER_MANIFEST: Array<[string, string, string, number]> = [
  ["math-core-ch-1", "math-ch1", "seed-math-ch1.json", 200],
  ["math-core-ch-2", "math-ch2", "seed-math-ch2.json", 200],
  ["math-core-ch-3", "math-ch3", "seed-math-ch3.json", 200],
  ["math-core-ch-4", "math-ch4", "seed-math-ch4.json", 200],
  ["math-core-ch-5", "math-ch5", "seed-math-ch5.json", 200],
  ["math-core-ch-6", "math-ch6", "seed-math-ch6.json", 200],
  ["math-core-ch-7", "math-ch7", "seed-math-ch7.json", 200],
  ["science-chemistry-ch-1", "chem-ch1", "seed-chem-ch1.json", 200],
  ["science-chemistry-ch-2", "chem-ch2", "seed-chem-ch2.json", 200],
  ["science-chemistry-ch-3", "chem-ch3", "seed-chem-ch3.json", 200],
  ["science-chemistry-ch-4", "chem-ch4", "seed-chem-ch4.json", 200],
  ["science-chemistry-ch-5", "chem-ch5", "seed-chem-ch5.json", 200],
  ["science-biology-ch-6", "bio-ch6", "seed-bio-ch6.json", 200],
  ["science-biology-ch-7", "bio-ch7", "seed-bio-ch7.json", 200],
  ["science-biology-ch-8", "bio-ch8", "seed-bio-ch8.json", 200],
  ["science-biology-ch-9", "bio-ch9", "seed-bio-ch9.json", 200],
  ["science-physics-environment-ch-10", "phy-ch10", "seed-phy-ch10.json", 200],
  ["science-physics-environment-ch-11", "phy-ch11", "seed-phy-ch11.json", 200],
  ["science-physics-environment-ch-12", "phy-ch12", "seed-phy-ch12.json", 200],
  ["science-physics-environment-ch-13", "phy-ch13", "seed-phy-ch13.json", 200],
  ["science-physics-environment-ch-14", "phy-ch14", "seed-phy-ch14.json", 200],
  ["science-physics-environment-ch-15", "phy-ch15", "seed-phy-ch15.json", 200],
  ["science-physics-environment-ch-16", "phy-ch16", "seed-phy-ch16.json", 200],
];

declare global {
  // eslint-disable-next-line no-var
  var __jauharCoreSeeded: boolean | undefined;
  // eslint-disable-next-line no-var
  var __jauharSeededQuestionChapters: Set<string> | undefined;
}

function loadSeedJson(filename: string): SeedQuestionEntry[] {
  const fullPath = path.join(/*turbopackIgnore: true*/ process.cwd(), "src", "lib", filename);
  if (!fs.existsSync(/*turbopackIgnore: true*/ fullPath)) return [];
  return JSON.parse(fs.readFileSync(/*turbopackIgnore: true*/ fullPath, "utf8")) as SeedQuestionEntry[];
}

export function normalizeQuestionHash(text: string): string {
  const normalized = text.trim().toLowerCase().replace(/\s+/g, " ");
  return crypto.createHash("sha256").update(normalized).digest("hex");
}

/** Fast (<2ms) seeding for subjects, chapters, and paper catalog only. */
export function ensureCoreSeeded(): void {
  if (globalThis.__jauharCoreSeeded) return;
  const db = getDb();

  const subjectCount = (db.prepare("SELECT COUNT(*) as c FROM subjects").get() as { c: number }).c;
  if (subjectCount === 0) {
    const insertSubj = db.prepare(
      "INSERT OR IGNORE INTO subjects (id, name_en, name_hi, book_en, book_hi, sort_order, is_elective_pair) VALUES (?, ?, ?, ?, ?, ?, ?)"
    );
    const insertChap = db.prepare(
      "INSERT OR IGNORE INTO chapters (id, subject_id, section_en, section_hi, chapter_number, title_en, title_hi, target_mcq_count, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, 200, ?)"
    );

    db.exec("BEGIN");
    try {
      for (const s of BSEB_SUBJECTS) {
        insertSubj.run(s.id, s.name_en, s.name_hi, s.book_en, s.book_hi, s.sort_order, s.is_elective_pair ?? 0);
      }
      for (const c of BSEB_CHAPTERS) {
        insertChap.run(
          c.id,
          c.subject_id,
          c.section_en,
          c.section_hi,
          c.chapter_number,
          c.title_en,
          c.title_hi,
          c.sort_order
        );
      }
      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }
  }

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
  }

  const bundledCount = (
    db.prepare("SELECT COUNT(*) as c FROM papers WHERE uploaded_by = 'bundled'").get() as { c: number }
  ).c;
  const entries = bundledPapers as BundledPaperEntry[];
  if (entries.length > 0 && bundledCount < entries.length) {
    const upsertBundled = db.prepare(`
      INSERT INTO papers (id, subject_id, year, shift, title, file_path, file_size, original_filename, is_official, uploaded_by, uploaded_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 'bundled', ?)
      ON CONFLICT(subject_id, year, shift) DO NOTHING
    `);
    const now = new Date().toISOString();
    db.exec("BEGIN");
    try {
      for (const entry of entries) {
        if (!entry.subjectId || !entry.year || !entry.file) continue;
        upsertBundled.run(
          `paper-bundled-${entry.file.replace(/\.pdf$/, "")}`,
          entry.subjectId,
          entry.year,
          entry.shiftCol,
          entry.title,
          entry.file,
          entry.size,
          entry.file,
          now
        );
      }
      db.prepare(`
        DELETE FROM papers
        WHERE shift = 'Annual' AND file_path IS NULL
          AND EXISTS (
            SELECT 1 FROM papers p2
            WHERE p2.subject_id = papers.subject_id
              AND p2.year = papers.year
              AND p2.file_path IS NOT NULL
          )
      `).run();
      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }
  }

  globalThis.__jauharCoreSeeded = true;
}

/** Fast (<1ms) lookup of manifest-seeded MCQ counts without loading all JSON files. */
export function getSeededQuestionCounts(): Map<string, number> {
  const map = new Map<string, number>();
  for (const [chapterId, , , count] of SEEDED_CHAPTER_MANIFEST) {
    map.set(chapterId, count);
  }
  return map;
}

/** Lazy per-chapter or full MCQ seeding so auth/papers/ping routes stay fast (<2ms). */
export function ensureQuestionsSeeded(onlyChapterId?: string): void {
  ensureCoreSeeded();
  if (globalThis.__jauharSeeded) return;
  if (!globalThis.__jauharSeededQuestionChapters) {
    globalThis.__jauharSeededQuestionChapters = new Set();
  }

  const targets = onlyChapterId
    ? SEEDED_CHAPTER_MANIFEST.filter(([cid]) => cid === onlyChapterId)
    : SEEDED_CHAPTER_MANIFEST;

  if (targets.length === 0) return;

  const db = getDb();
  const nowSeed = new Date().toISOString();
  const insertBatch = db.prepare(`
    INSERT OR IGNORE INTO question_batches (id, chapter_id, batch_number, total_generated, duplicates_removed, status, checked_at, published_at, created_at)
    VALUES (?, ?, ?, ?, 0, 'published', ?, ?, ?)
  `);
  const insertQuestion = db.prepare(`
    INSERT OR IGNORE INTO questions (
      id, chapter_id, question_en, question_hi, options_en_json, options_hi_json,
      correct_index, explanation_en, explanation_hi, question_hash, batch_id, status, checked_by, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'published', 'system-verified', ?)
  `);

  for (const [chapterId, prefix, filename, expectedCount] of targets) {
    if (globalThis.__jauharSeededQuestionChapters.has(chapterId)) continue;

    const existingCount = (
      db.prepare("SELECT COUNT(*) as c FROM questions WHERE chapter_id = ?").get(chapterId) as { c: number }
    ).c;
    if (existingCount >= expectedCount) {
      globalThis.__jauharSeededQuestionChapters.add(chapterId);
      continue;
    }

    const rows = loadSeedJson(filename);
    if (rows.length === 0) continue;

    const batchIds = new Map<number, string>();
    db.exec("BEGIN");
    try {
      for (let b = 1; b <= 10; b++) {
        const bId = `batch-${prefix}-${b}`;
        batchIds.set(b, bId);
        insertBatch.run(bId, chapterId, b, 20, nowSeed, nowSeed, nowSeed);
      }

      for (let i = 0; i < rows.length; i++) {
        const q = rows[i];
        const bId = batchIds.get(q.batch_number) ?? `batch-${prefix}-1`;
        insertQuestion.run(
          `q-${prefix}-${String(i + 1).padStart(3, "0")}`,
          chapterId,
          q.question_en,
          q.question_hi,
          JSON.stringify(q.options_en),
          JSON.stringify(q.options_hi),
          q.correct_index,
          q.explanation_en,
          q.explanation_hi,
          normalizeQuestionHash(q.question_en),
          bId,
          nowSeed
        );
      }
      db.exec("COMMIT");
      globalThis.__jauharSeededQuestionChapters.add(chapterId);
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }
  }

  if (
    !onlyChapterId &&
    SEEDED_CHAPTER_MANIFEST.every(([cid]) => globalThis.__jauharSeededQuestionChapters?.has(cid))
  ) {
    globalThis.__jauharSeeded = true;
  }
}

export function ensureSeeded(): void {
  ensureCoreSeeded();
  ensureQuestionsSeeded();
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

  const remCount = (
    db.prepare("SELECT COUNT(*) as c FROM reminder_settings WHERE user_id = ?").get(userId) as { c: number }
  ).c;
  if (remCount === 0) {
    db.prepare(`
      INSERT OR IGNORE INTO reminder_settings (user_id, enabled, start_hour, end_hour, interval_minutes, timezone)
      VALUES (?, 1, 6, 22, 60, 'Asia/Kolkata')
    `).run(userId);
  }
}
