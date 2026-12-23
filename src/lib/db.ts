import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";

const DATA_DIR = process.env.VERCEL
  ? path.join("/tmp", "jauhar-data")
  : path.join(process.cwd(), "data");
const DB_PATH = path.join(DATA_DIR, "jauhar.db");

declare global {
  // eslint-disable-next-line no-var
  var __jauharDb: DatabaseSync | undefined;
  // eslint-disable-next-line no-var
  var __jauharSeeded: boolean | undefined;
}

function initSchema(db: DatabaseSync) {
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT,
      google_id TEXT UNIQUE,
      role TEXT NOT NULL DEFAULT 'student',
      preferred_lang TEXT NOT NULL DEFAULT 'en',
      second_language TEXT NOT NULL DEFAULT 'sanskrit',
      wallpaper_choice INTEGER NOT NULL DEFAULT 1,
      last_seen_at TEXT,
      active_minutes INTEGER NOT NULL DEFAULT 0,
      active_seconds INTEGER NOT NULL DEFAULT 0,
      login_count INTEGER NOT NULL DEFAULT 1,
      open_count INTEGER NOT NULL DEFAULT 0,
      open_timestamps_json TEXT NOT NULL DEFAULT '[]',
      last_tab TEXT,
      last_chapter_id TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS revoked_sessions (
      sid TEXT PRIMARY KEY,
      revoked_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS subjects (
      id TEXT PRIMARY KEY,
      name_en TEXT NOT NULL,
      name_hi TEXT NOT NULL,
      book_en TEXT NOT NULL,
      book_hi TEXT NOT NULL,
      sort_order INTEGER NOT NULL,
      is_elective_pair INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS chapters (
      id TEXT PRIMARY KEY,
      subject_id TEXT NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
      section_en TEXT NOT NULL DEFAULT '',
      section_hi TEXT NOT NULL DEFAULT '',
      chapter_number INTEGER NOT NULL,
      title_en TEXT NOT NULL,
      title_hi TEXT NOT NULL,
      target_mcq_count INTEGER NOT NULL DEFAULT 200,
      sort_order INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS question_batches (
      id TEXT PRIMARY KEY,
      chapter_id TEXT NOT NULL REFERENCES chapters(id) ON DELETE CASCADE,
      batch_number INTEGER NOT NULL,
      total_generated INTEGER NOT NULL,
      duplicates_removed INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'draft',
      checked_at TEXT,
      published_at TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS questions (
      id TEXT PRIMARY KEY,
      chapter_id TEXT NOT NULL REFERENCES chapters(id) ON DELETE CASCADE,
      question_en TEXT NOT NULL,
      question_hi TEXT NOT NULL,
      options_en_json TEXT NOT NULL,
      options_hi_json TEXT NOT NULL,
      correct_index INTEGER NOT NULL,
      explanation_en TEXT NOT NULL,
      explanation_hi TEXT NOT NULL,
      question_hash TEXT NOT NULL,
      batch_id TEXT,
      status TEXT NOT NULL DEFAULT 'draft',
      checked_by TEXT,
      created_at TEXT NOT NULL,
      UNIQUE(chapter_id, question_hash)
    );

    CREATE TABLE IF NOT EXISTS user_question_attempts (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      question_id TEXT NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
      chapter_id TEXT NOT NULL REFERENCES chapters(id) ON DELETE CASCADE,
      selected_index INTEGER NOT NULL,
      is_correct INTEGER NOT NULL,
      attempts_count INTEGER NOT NULL DEFAULT 1,
      needs_retry INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (user_id, question_id)
    );

    CREATE TABLE IF NOT EXISTS user_chapter_progress (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      chapter_id TEXT NOT NULL REFERENCES chapters(id) ON DELETE CASCADE,
      is_completed INTEGER NOT NULL DEFAULT 0,
      answered_count INTEGER NOT NULL DEFAULT 0,
      correct_count INTEGER NOT NULL DEFAULT 0,
      last_practiced_at TEXT,
      PRIMARY KEY (user_id, chapter_id)
    );

    CREATE TABLE IF NOT EXISTS study_activity_days (
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      study_date TEXT NOT NULL,
      questions_answered INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (user_id, study_date)
    );

    CREATE TABLE IF NOT EXISTS practice_sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      chapter_id TEXT NOT NULL REFERENCES chapters(id) ON DELETE CASCADE,
      mode TEXT NOT NULL DEFAULT 'next10',
      total_questions INTEGER NOT NULL,
      correct_count INTEGER NOT NULL,
      wrong_count INTEGER NOT NULL,
      items_json TEXT NOT NULL,
      completed_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS papers (
      id TEXT PRIMARY KEY,
      subject_id TEXT NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
      year INTEGER NOT NULL,
      shift TEXT NOT NULL DEFAULT 'Annual',
      title TEXT NOT NULL,
      file_path TEXT,
      file_size INTEGER,
      original_filename TEXT,
      is_official INTEGER NOT NULL DEFAULT 1,
      uploaded_by TEXT,
      uploaded_at TEXT,
      UNIQUE(subject_id, year, shift)
    );

    CREATE TABLE IF NOT EXISTS exam_schedule (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      subject_id TEXT NOT NULL,
      subject_label_en TEXT NOT NULL,
      subject_label_hi TEXT NOT NULL,
      exam_date TEXT NOT NULL,
      shift TEXT NOT NULL,
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      is_verified_official INTEGER NOT NULL DEFAULT 1,
      notes TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS push_subscriptions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      endpoint TEXT UNIQUE NOT NULL,
      p256dh TEXT NOT NULL,
      auth TEXT NOT NULL,
      user_agent TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS reminder_settings (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      enabled INTEGER NOT NULL DEFAULT 1,
      paused_until TEXT,
      start_hour INTEGER NOT NULL DEFAULT 6,
      end_hour INTEGER NOT NULL DEFAULT 22,
      interval_minutes INTEGER NOT NULL DEFAULT 60,
      timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
      last_sent_slot TEXT
    );

    CREATE TABLE IF NOT EXISTS ai_usage_logs (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      usage_date TEXT NOT NULL,
      subject_id TEXT,
      chapter_id TEXT,
      prompt_preview TEXT,
      created_at TEXT NOT NULL
    );
  `);

  const alterColumns = [
    "ALTER TABLE users ADD COLUMN last_seen_at TEXT",
    "ALTER TABLE users ADD COLUMN active_minutes INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE users ADD COLUMN active_seconds INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE users ADD COLUMN login_count INTEGER NOT NULL DEFAULT 1",
    "ALTER TABLE users ADD COLUMN open_count INTEGER NOT NULL DEFAULT 0",
    "ALTER TABLE users ADD COLUMN open_timestamps_json TEXT NOT NULL DEFAULT '[]'",
    "ALTER TABLE users ADD COLUMN last_tab TEXT",
    "ALTER TABLE users ADD COLUMN last_chapter_id TEXT",
  ];
  for (const sql of alterColumns) {
    try {
      db.exec(sql);
    } catch {
      // Column already exists on existing DB
    }
  }
}

export function getDb(): DatabaseSync {
  if (!globalThis.__jauharDb) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const db = new DatabaseSync(DB_PATH);
    initSchema(db);
    globalThis.__jauharDb = db;
  }
  return globalThis.__jauharDb;
}

export function getIstDateString(date = new Date()): string {
  const ist = new Date(date.getTime() + 5.5 * 60 * 60 * 1000);
  return ist.toISOString().slice(0, 10);
}
