import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getCurrentUser, isAdminAuthorized } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { ensureCoreSeeded } from "@/lib/seed";
import {
  BlobPaperRecord,
  deleteBlobPaper,
  isPaperBlobEnabled,
  listBlobPapers,
  saveBlobPaper,
} from "@/lib/papers-blob-store";

const STORAGE_DIR = process.env.VERCEL
  ? path.join(/*turbopackIgnore: true*/ "/tmp", "jauhar-papers")
  : path.join(/*turbopackIgnore: true*/ process.cwd(), "storage", "papers");

function paperExistsOnDisk(filePath: string | null): boolean {
  if (!filePath) return false;
  const baseName = path.basename(filePath);
  if (!baseName || baseName !== filePath) return false;
  if (fs.existsSync(/*turbopackIgnore: true*/ path.join(STORAGE_DIR, baseName))) return true;
  // Also recognize bundled 2018-2026 PDFs traced in file route without pulling all PDFs into list route
  return /^bseb-20\d{2}-.*\.pdf$/.test(baseName);
}

export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  ensureCoreSeeded();
  const url = new URL(req.url);
  const subjectId = url.searchParams.get("subjectId") || "all";
  const yearParam = url.searchParams.get("year") || "all";
  const sortOrder = url.searchParams.get("sort") === "asc" ? "ASC" : "DESC";

  const db = getDb();

  // Re-sync any admin-uploaded papers persisted in Vercel Blob into current DB instance
  const blobPapers: BlobPaperRecord[] = await listBlobPapers().catch(() => []);
  const blobFileSet = new Set(blobPapers.map((b) => b.file_path));
  for (const bp of blobPapers) {
    db.prepare(`
      INSERT INTO papers (id, subject_id, year, shift, title, file_path, file_size, original_filename, is_official, uploaded_by, uploaded_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(subject_id, year, shift) DO UPDATE SET
        title = excluded.title,
        file_path = excluded.file_path,
        file_size = excluded.file_size,
        original_filename = excluded.original_filename,
        is_official = excluded.is_official,
        uploaded_by = excluded.uploaded_by,
        uploaded_at = excluded.uploaded_at
    `).run(
      bp.id,
      bp.subject_id,
      bp.year,
      bp.shift,
      bp.title,
      bp.file_path,
      bp.file_size,
      bp.original_filename,
      bp.is_official,
      bp.uploaded_by,
      bp.uploaded_at
    );
  }

  let query = `
    SELECT p.*, s.name_en as subject_name_en, s.name_hi as subject_name_hi
    FROM papers p
    JOIN subjects s ON s.id = p.subject_id
    WHERE 1=1
  `;
  const params: Array<string | number> = [];

  if (subjectId !== "all") {
    query += " AND p.subject_id = ?";
    params.push(subjectId);
  }
  if (yearParam !== "all" && !Number.isNaN(Number(yearParam))) {
    query += " AND p.year = ?";
    params.push(Number(yearParam));
  }

  query += ` ORDER BY p.year ${sortOrder}, s.sort_order ASC`;

  const rows = db.prepare(query).all(...params) as Array<{
    id: string;
    subject_id: string;
    year: number;
    shift: string;
    title: string;
    file_path: string | null;
    file_size: number | null;
    original_filename: string | null;
    is_official: number;
    uploaded_at: string | null;
    subject_name_en: string;
    subject_name_hi: string;
  }>;

  const papers = rows.map((r) => ({
    ...r,
    is_available:
      paperExistsOnDisk(r.file_path) || Boolean(r.file_path && blobFileSet.has(r.file_path)),
  }));

  return NextResponse.json({ papers });
}

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user || !(await isAdminAuthorized(user))) {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  ensureCoreSeeded();
  const formData = await req.formData();
  const file = formData.get("file");
  const subjectId = String(formData.get("subjectId") ?? "");
  const year = Number(formData.get("year"));
  const shift = String(formData.get("shift") ?? "Annual").trim() || "Annual";
  const title = String(formData.get("title") ?? "").trim();
  const isOfficial = formData.get("isOfficial") === "false" ? 0 : 1;

  if (!(file instanceof File)) {
    return NextResponse.json({ error: "PDF file is required." }, { status: 400 });
  }
  if (!subjectId || Number.isNaN(year) || year < 2014 || year > 2026) {
    return NextResponse.json(
      { error: "Valid subject and year (2014-2026) are required." },
      { status: 400 }
    );
  }
  if (file.size > 30 * 1024 * 1024) {
    return NextResponse.json({ error: "PDF exceeds 30 MB limit." }, { status: 400 });
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  // Verify actual PDF magic bytes (%PDF-)
  if (buffer.subarray(0, 5).toString("ascii") !== "%PDF-") {
    return NextResponse.json(
      { error: "Uploaded file is not a valid PDF document." },
      { status: 400 }
    );
  }

  const db = getDb();
  const subj = db.prepare("SELECT name_en FROM subjects WHERE id = ?").get(subjectId) as
    | { name_en: string }
    | undefined;
  if (!subj) {
    return NextResponse.json({ error: "Subject not found." }, { status: 404 });
  }

  fs.mkdirSync(STORAGE_DIR, { recursive: true });
  const safeShift = shift.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  const filename = `${subjectId}-${year}-${safeShift}-${crypto.randomUUID().slice(0, 6)}.pdf`;
  const destPath = path.join(STORAGE_DIR, filename);
  fs.writeFileSync(destPath, buffer);

  const paperTitle = title || `BSEB Class 10 ${subj.name_en} (${year} - ${shift})`;
  const now = new Date().toISOString();

  // Check if slot exists for (subject_id, year, shift)
  const existing = db
    .prepare("SELECT id, file_path FROM papers WHERE subject_id = ? AND year = ? AND shift = ?")
    .get(subjectId, year, shift) as { id: string; file_path: string | null } | undefined;

  if (existing) {
    if (existing.file_path) {
      const oldPath = path.join(STORAGE_DIR, existing.file_path);
      if (fs.existsSync(oldPath)) fs.unlinkSync(oldPath);
    }
    db.prepare(`
      UPDATE papers
      SET title = ?, file_path = ?, file_size = ?, original_filename = ?, is_official = ?, uploaded_by = ?, uploaded_at = ?
      WHERE id = ?
    `).run(paperTitle, filename, buffer.length, file.name, isOfficial, user.email, now, existing.id);

    if (isPaperBlobEnabled()) {
      await saveBlobPaper(
        {
          id: existing.id,
          subject_id: subjectId,
          year,
          shift,
          title: paperTitle,
          file_path: filename,
          file_size: buffer.length,
          original_filename: file.name,
          is_official: isOfficial,
          uploaded_by: user.email,
          uploaded_at: now,
        },
        buffer
      );
    }
    return NextResponse.json({ ok: true, id: existing.id });
  }

  const newId = `paper-${subjectId}-${year}-${safeShift}`;
  db.prepare(`
    INSERT INTO papers (id, subject_id, year, shift, title, file_path, file_size, original_filename, is_official, uploaded_by, uploaded_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    newId,
    subjectId,
    year,
    shift,
    paperTitle,
    filename,
    buffer.length,
    file.name,
    isOfficial,
    user.email,
    now
  );

  if (isPaperBlobEnabled()) {
    await saveBlobPaper(
      {
        id: newId,
        subject_id: subjectId,
        year,
        shift,
        title: paperTitle,
        file_path: filename,
        file_size: buffer.length,
        original_filename: file.name,
        is_official: isOfficial,
        uploaded_by: user.email,
        uploaded_at: now,
      },
      buffer
    );
  }

  return NextResponse.json({ ok: true, id: newId });
}

export async function DELETE(req: Request) {
  const user = await getCurrentUser();
  if (!user || !(await isAdminAuthorized(user))) {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  const url = new URL(req.url);
  const paperId = url.searchParams.get("paperId");
  if (!paperId) {
    return NextResponse.json({ error: "paperId is required" }, { status: 400 });
  }

  const db = getDb();
  const row = db.prepare("SELECT file_path FROM papers WHERE id = ?").get(paperId) as
    | { file_path: string | null }
    | undefined;
  if (!row) {
    return NextResponse.json({ error: "Paper not found" }, { status: 404 });
  }

  if (row.file_path) {
    const fullPath = path.join(STORAGE_DIR, row.file_path);
    if (fs.existsSync(fullPath)) fs.unlinkSync(fullPath);
  }

  await deleteBlobPaper(paperId, row.file_path).catch(() => {});

  db.prepare(
    "UPDATE papers SET file_path = NULL, file_size = NULL, original_filename = NULL, uploaded_by = NULL, uploaded_at = NULL WHERE id = ?"
  ).run(paperId);

  return NextResponse.json({ ok: true });
}
