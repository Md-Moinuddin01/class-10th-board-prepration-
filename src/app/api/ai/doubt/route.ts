import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getDb, getIstDateString } from "@/lib/db";

const DEFAULT_DAILY_LIMIT = 20;

function getDailyLimit(): number {
  const raw = Number(process.env.AI_DAILY_LIMIT || DEFAULT_DAILY_LIMIT);
  return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : DEFAULT_DAILY_LIMIT;
}

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = getDb();
  const todayIst = getIstDateString();
  const usedRow = db
    .prepare("SELECT COUNT(*) as c FROM ai_usage_logs WHERE user_id = ? AND usage_date = ?")
    .get(user.id, todayIst) as { c: number };

  const limit = getDailyLimit();
  const provider = process.env.OPENAI_API_KEY
    ? "openai"
    : process.env.AI_GATEWAY_API_KEY
    ? "ai-gateway"
    : process.env.GEMINI_API_KEY
    ? "gemini"
    : null;

  return NextResponse.json({
    aiConfigured: Boolean(provider),
    provider,
    dailyLimit: limit,
    usedToday: usedRow.c,
    remainingToday: Math.max(0, limit - usedRow.c),
  });
}

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const openaiKey = process.env.OPENAI_API_KEY;
  const gatewayKey = process.env.AI_GATEWAY_API_KEY;
  const geminiKey = process.env.GEMINI_API_KEY;

  if (!openaiKey && !gatewayKey && !geminiKey) {
    return NextResponse.json(
      {
        error:
          "AI Doubt Assistant requires OPENAI_API_KEY (or AI_GATEWAY_API_KEY / GEMINI_API_KEY) in server environment variables.",
      },
      { status: 503 }
    );
  }

  const db = getDb();
  const todayIst = getIstDateString();
  const limit = getDailyLimit();
  const usedRow = db
    .prepare("SELECT COUNT(*) as c FROM ai_usage_logs WHERE user_id = ? AND usage_date = ?")
    .get(user.id, todayIst) as { c: number };

  if (usedRow.c >= limit) {
    return NextResponse.json(
      {
        error: `Daily AI limit reached (${limit} doubts/day). Please review your chapter notes or try again tomorrow!`,
      },
      { status: 429 }
    );
  }

  const body = await req.json();
  const question = String(body.question ?? "").trim();
  const subjectId = String(body.subjectId ?? "");
  const chapterId = String(body.chapterId ?? "");
  const responseLang = body.lang === "hi" ? "Hindi" : "English";

  if (question.length < 3 || question.length > 1500) {
    return NextResponse.json(
      { error: "Please enter a clear doubt (3-1500 characters)." },
      { status: 400 }
    );
  }

  const chapter = chapterId
    ? (db
        .prepare(
          `SELECT c.title_en, c.title_hi, s.name_en, s.name_hi
           FROM chapters c JOIN subjects s ON s.id = c.subject_id WHERE c.id = ?`
        )
        .get(chapterId) as
        | { title_en: string; title_hi: string; name_en: string; name_hi: string }
        | undefined)
    : undefined;

  const subject = subjectId
    ? (db.prepare("SELECT name_en, name_hi FROM subjects WHERE id = ?").get(subjectId) as
        | { name_en: string; name_hi: string }
        | undefined)
    : undefined;

  const contextLabel = chapter
    ? `Subject: ${chapter.name_en} (${chapter.name_hi}), Chapter: ${chapter.title_en} (${chapter.title_hi})`
    : subject
    ? `Subject: ${subject.name_en} (${subject.name_hi})`
    : "BSEB Class 10 General Syllabus";

  const systemInstruction = `You are a helpful Bihar Board (BSEB) Class 10 Matric exam tutor for ${user.name}.
Respond strictly in ${responseLang} (use simple, clear Class 10 level language).
Context: ${contextLabel}.
Rules:
1. Explain the concept or problem step by step at Class 10 level.
2. Include a short section titled "${
    responseLang === "Hindi" ? "बोर्ड परीक्षा में उत्तर कैसे लिखें" : "How to Write a Good Board Answer"
  }" showing how to present steps, formulas, or points to get full marks in BSEB Matric exams.
3. If the student's question is unclear, missing numbers/conditions, outside Class 10 BSEB syllabus, or you are unsure about an exact factual detail, explicitly say you are unsure and explain what needs to be checked in the BTBC textbook rather than guessing.`;

  let replyText = "";

  if (openaiKey || gatewayKey) {
    const endpoint = openaiKey
      ? "https://api.openai.com/v1/chat/completions"
      : "https://ai-gateway.vercel.sh/v1/chat/completions";
    const model = openaiKey ? "gpt-4o-mini" : "openai/gpt-4o-mini";
    const bearer = openaiKey || gatewayKey || "";

    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${bearer}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.35,
        max_tokens: 1000,
        messages: [
          { role: "system", content: systemInstruction },
          { role: "user", content: question },
        ],
      }),
    });

    if (!res.ok) {
      return NextResponse.json(
        { error: `AI provider error (${res.status}). Check your server OpenAI / AI Gateway key and credits.` },
        { status: 502 }
      );
    }
    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    replyText = data.choices?.[0]?.message?.content?.trim() || "";
  } else if (geminiKey) {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(
        geminiKey
      )}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemInstruction }] },
          contents: [{ parts: [{ text: question }] }],
          generationConfig: { temperature: 0.35, maxOutputTokens: 1000 },
        }),
      }
    );

    if (!res.ok) {
      return NextResponse.json(
        { error: `AI provider error (${res.status}). Check server GEMINI_API_KEY.` },
        { status: 502 }
      );
    }
    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    replyText = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || "";
  }

  if (!replyText) {
    return NextResponse.json({ error: "AI returned an empty response." }, { status: 502 });
  }

  db.prepare(`
    INSERT INTO ai_usage_logs (id, user_id, usage_date, subject_id, chapter_id, prompt_preview, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    crypto.randomUUID(),
    user.id,
    todayIst,
    subjectId || null,
    chapterId || null,
    question.slice(0, 120),
    new Date().toISOString()
  );

  return NextResponse.json({
    reply: replyText,
    usedToday: usedRow.c + 1,
    dailyLimit: limit,
    remainingToday: Math.max(0, limit - (usedRow.c + 1)),
  });
}
