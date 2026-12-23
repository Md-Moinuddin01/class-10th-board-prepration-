import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getCurrentUser, isAdminAuthorized } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { ensureQuestionsSeeded, normalizeQuestionHash } from "@/lib/seed";

interface IncomingQuestion {
  question_en: string;
  question_hi?: string;
  options_en: string[];
  options_hi?: string[];
  correct_index: number;
  explanation_en: string;
  explanation_hi?: string;
}

function sanitizeQuestion(raw: IncomingQuestion): IncomingQuestion | null {
  const qEn = String(raw.question_en ?? "").trim();
  const qHi = String(raw.question_hi ?? qEn).trim();
  const optsEn = Array.isArray(raw.options_en) ? raw.options_en.map((o) => String(o).trim()) : [];
  const optsHi = Array.isArray(raw.options_hi) && raw.options_hi.length === 4
    ? raw.options_hi.map((o) => String(o).trim())
    : optsEn;
  const correctIdx = Number(raw.correct_index);
  const expEn = String(raw.explanation_en ?? "").trim();
  const expHi = String(raw.explanation_hi ?? expEn).trim();

  if (
    !qEn ||
    optsEn.length !== 4 ||
    optsEn.some((o) => !o) ||
    new Set(optsEn).size !== 4 ||
    Number.isNaN(correctIdx) ||
    correctIdx < 0 ||
    correctIdx > 3 ||
    !expEn
  ) {
    return null;
  }

  return {
    question_en: qEn,
    question_hi: qHi,
    options_en: optsEn,
    options_hi: optsHi,
    correct_index: correctIdx,
    explanation_en: expEn,
    explanation_hi: expHi,
  };
}

export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user || !(await isAdminAuthorized(user))) {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  const url = new URL(req.url);
  const chapterId = url.searchParams.get("chapterId") || "math-core-ch-1";
  ensureQuestionsSeeded(chapterId);
  const db = getDb();

  const batches = db
    .prepare("SELECT * FROM question_batches WHERE chapter_id = ? ORDER BY batch_number DESC")
    .all(chapterId);

  const questions = db
    .prepare("SELECT * FROM questions WHERE chapter_id = ? ORDER BY created_at DESC, id ASC LIMIT 250")
    .all(chapterId)
    .map((r: Record<string, unknown>) => ({
      ...r,
      options_en: JSON.parse(String(r.options_en_json)),
      options_hi: JSON.parse(String(r.options_hi_json)),
    }));

  const counts = db
    .prepare(
      `SELECT
         COUNT(*) as total,
         COALESCE(SUM(CASE WHEN status = 'draft' THEN 1 ELSE 0 END), 0) as draft_count,
         COALESCE(SUM(CASE WHEN status = 'verified' THEN 1 ELSE 0 END), 0) as verified_count,
         COALESCE(SUM(CASE WHEN status = 'published' THEN 1 ELSE 0 END), 0) as published_count
       FROM questions WHERE chapter_id = ?`
    )
    .get(chapterId);

  return NextResponse.json({
    counts,
    batches,
    questions,
    aiBatchGeneratorEnabled: Boolean(process.env.GEMINI_API_KEY),
  });
}

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user || !(await isAdminAuthorized(user))) {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  const body = await req.json();
  const chapterId = String(body.chapterId ?? "");
  ensureQuestionsSeeded(chapterId);
  const action = String(body.action ?? "import_batch");
  const db = getDb();

  const chapter = db
    .prepare(
      `SELECT c.*, s.name_en as subject_name_en, s.name_hi as subject_name_hi
       FROM chapters c JOIN subjects s ON s.id = c.subject_id WHERE c.id = ?`
    )
    .get(chapterId) as
    | {
        id: string;
        title_en: string;
        title_hi: string;
        subject_name_en: string;
      }
    | undefined;

  if (!chapter) {
    return NextResponse.json({ error: "Chapter not found" }, { status: 404 });
  }

  let itemsToImport: IncomingQuestion[] = [];

  if (action === "generate_batch_ai") {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        {
          error:
            "GEMINI_API_KEY is required on the server to generate a batch of 20 questions. Add it to .env.local or use JSON/manual import.",
        },
        { status: 503 }
      );
    }

    const prompt = `Generate exactly 20 unique, high-accuracy Bihar Board (BSEB) Class 10 Matric exam multiple-choice questions for:
Subject: ${chapter.subject_name_en}
Chapter: ${chapter.title_en} (${chapter.title_hi})

Return ONLY a valid JSON array of 20 objects, each with:
- "question_en": string
- "question_hi": string (Hindi translation)
- "options_en": array of 4 distinct strings
- "options_hi": array of 4 distinct Hindi option strings
- "correct_index": integer 0, 1, 2, or 3
- "explanation_en": short Class 10 explanation
- "explanation_hi": short Class 10 Hindi explanation`;

    const geminiRes = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(
        apiKey
      )}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: "application/json", temperature: 0.4 },
        }),
      }
    );

    if (!geminiRes.ok) {
      const errText = await geminiRes.text();
      return NextResponse.json(
        { error: `AI generation failed (${geminiRes.status}): ${errText.slice(0, 200)}` },
        { status: 502 }
      );
    }

    const gJson = (await geminiRes.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const rawText = gJson.candidates?.[0]?.content?.parts?.[0]?.text || "[]";
    try {
      const parsed = JSON.parse(rawText);
      if (!Array.isArray(parsed)) throw new Error("Not an array");
      itemsToImport = parsed;
    } catch {
      return NextResponse.json({ error: "AI returned invalid JSON format." }, { status: 502 });
    }
  } else if (action === "add_one") {
    itemsToImport = [body.question as IncomingQuestion];
  } else {
    if (!Array.isArray(body.questions)) {
      return NextResponse.json({ error: "questions array is required" }, { status: 400 });
    }
    itemsToImport = body.questions;
  }

  const validItems: IncomingQuestion[] = [];
  let invalidCount = 0;
  for (const item of itemsToImport) {
    const clean = sanitizeQuestion(item);
    if (clean) validItems.push(clean);
    else invalidCount++;
  }

  if (validItems.length === 0) {
    return NextResponse.json(
      { error: "No valid 4-option MCQs found in input.", invalidCount },
      { status: 400 }
    );
  }

  // Split into batches of 20, deduplicate against DB and within batch, save as 'draft' until checked!
  const existingRows = db
    .prepare("SELECT question_hash FROM questions WHERE chapter_id = ?")
    .all(chapterId) as Array<{ question_hash: string }>;
  const seenHashes = new Set(existingRows.map((r) => r.question_hash));

  const maxBatchRow = db
    .prepare("SELECT COALESCE(MAX(batch_number), 0) as m FROM question_batches WHERE chapter_id = ?")
    .get(chapterId) as { m: number };
  let nextBatchNum = maxBatchRow.m + 1;

  const now = new Date().toISOString();
  let totalInserted = 0;
  let duplicatesRemoved = 0;
  const createdBatchIds: string[] = [];

  const insertBatch = db.prepare(`
    INSERT INTO question_batches (id, chapter_id, batch_number, total_generated, duplicates_removed, status, created_at)
    VALUES (?, ?, ?, ?, ?, 'draft', ?)
  `);
  const insertQ = db.prepare(`
    INSERT INTO questions (
      id, chapter_id, question_en, question_hi, options_en_json, options_hi_json,
      correct_index, explanation_en, explanation_hi, question_hash, batch_id, status, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', ?)
  `);

  db.exec("BEGIN");
  try {
    for (let offset = 0; offset < validItems.length; offset += 20) {
      const slice = validItems.slice(offset, offset + 20);
      const batchId = crypto.randomUUID();
      let batchInserted = 0;
      let batchDupes = 0;

      for (const item of slice) {
        const hash = normalizeQuestionHash(item.question_en);
        if (seenHashes.has(hash)) {
          batchDupes++;
          duplicatesRemoved++;
          continue;
        }
        seenHashes.add(hash);
        insertQ.run(
          crypto.randomUUID(),
          chapterId,
          item.question_en,
          item.question_hi || item.question_en,
          JSON.stringify(item.options_en),
          JSON.stringify(item.options_hi || item.options_en),
          item.correct_index,
          item.explanation_en,
          item.explanation_hi || item.explanation_en,
          hash,
          batchId,
          now
        );
        batchInserted++;
        totalInserted++;
      }

      if (batchInserted > 0 || batchDupes > 0) {
        insertBatch.run(batchId, chapterId, nextBatchNum++, batchInserted, batchDupes, now);
        createdBatchIds.push(batchId);
      }
    }
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }

  return NextResponse.json({
    ok: true,
    inserted: totalInserted,
    duplicatesRemoved,
    invalidCount,
    batchesCreated: createdBatchIds.length,
    status: "draft",
  });
}

export async function PATCH(req: Request) {
  const user = await getCurrentUser();
  if (!user || !(await isAdminAuthorized(user))) {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  const body = await req.json();
  ensureQuestionsSeeded();
  const db = getDb();
  const now = new Date().toISOString();

  // Check / verify a question or batch, and publish ONLY after answers are checked
  if (body.action === "verify_question") {
    const qId = String(body.questionId ?? "");
    db.prepare("UPDATE questions SET status = 'verified', checked_by = ? WHERE id = ?").run(
      user.email,
      qId
    );
    return NextResponse.json({ ok: true, status: "verified" });
  }

  if (body.action === "publish_question") {
    const qId = String(body.questionId ?? "");
    const q = db.prepare("SELECT status, checked_by FROM questions WHERE id = ?").get(qId) as
      | { status: string; checked_by: string | null }
      | undefined;
    if (!q) return NextResponse.json({ error: "Question not found" }, { status: 404 });
    if (q.status !== "verified" && !q.checked_by) {
      return NextResponse.json(
        { error: "Answers must be checked (verified) before publishing." },
        { status: 400 }
      );
    }
    db.prepare("UPDATE questions SET status = 'published' WHERE id = ?").run(qId);
    return NextResponse.json({ ok: true, status: "published" });
  }

  if (body.action === "verify_batch") {
    const batchId = String(body.batchId ?? "");
    db.prepare(
      "UPDATE questions SET status = 'verified', checked_by = ? WHERE batch_id = ? AND status = 'draft'"
    ).run(user.email, batchId);
    db.prepare(
      "UPDATE question_batches SET status = 'checked', checked_at = ? WHERE id = ?"
    ).run(now, batchId);
    return NextResponse.json({ ok: true, status: "checked" });
  }

  if (body.action === "publish_batch") {
    const batchId = String(body.batchId ?? "");
    const batch = db
      .prepare("SELECT status, checked_at FROM question_batches WHERE id = ?")
      .get(batchId) as { status: string; checked_at: string | null } | undefined;
    if (!batch) return NextResponse.json({ error: "Batch not found" }, { status: 404 });
    if (batch.status !== "checked" && !batch.checked_at) {
      return NextResponse.json(
        { error: "Verify/check batch answers before publishing." },
        { status: 400 }
      );
    }
    db.prepare("UPDATE questions SET status = 'published' WHERE batch_id = ?").run(batchId);
    db.prepare(
      "UPDATE question_batches SET status = 'published', published_at = ? WHERE id = ?"
    ).run(now, batchId);
    return NextResponse.json({ ok: true, status: "published" });
  }

  if (body.action === "edit_question") {
    const qId = String(body.questionId ?? "");
    const clean = sanitizeQuestion(body.question as IncomingQuestion);
    if (!clean) {
      return NextResponse.json({ error: "Invalid question fields" }, { status: 400 });
    }
    const newHash = normalizeQuestionHash(clean.question_en);
    db.prepare(`
      UPDATE questions
      SET question_en = ?, question_hi = ?, options_en_json = ?, options_hi_json = ?,
          correct_index = ?, explanation_en = ?, explanation_hi = ?, question_hash = ?,
          checked_by = ?, status = CASE WHEN status = 'published' THEN 'published' ELSE 'verified' END
      WHERE id = ?
    `).run(
      clean.question_en,
      clean.question_hi || clean.question_en,
      JSON.stringify(clean.options_en),
      JSON.stringify(clean.options_hi || clean.options_en),
      clean.correct_index,
      clean.explanation_en,
      clean.explanation_hi || clean.explanation_en,
      newHash,
      user.email,
      qId
    );
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
}

export async function DELETE(req: Request) {
  const user = await getCurrentUser();
  if (!user || !(await isAdminAuthorized(user))) {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }
  const url = new URL(req.url);
  const questionId = url.searchParams.get("questionId");
  if (!questionId) {
    return NextResponse.json({ error: "questionId required" }, { status: 400 });
  }
  const db = getDb();
  db.prepare("DELETE FROM questions WHERE id = ?").run(questionId);
  return NextResponse.json({ ok: true });
}
