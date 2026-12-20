"use client";

import { useEffect, useState } from "react";
import { Send, Sparkles, AlertTriangle } from "lucide-react";
import { Lang } from "@/lib/i18n";
import { ChapterItem, SubjectItem } from "./SubjectsView";

interface ChatMsg {
  role: "user" | "assistant";
  text: string;
}

export function AskDoubtView({
  lang,
  subjects,
  chapters,
}: {
  lang: Lang;
  subjects: SubjectItem[];
  chapters: ChapterItem[];
}) {
  const [subjectId, setSubjectId] = useState("math");
  const [chapterId, setChapterId] = useState("math-core-ch-1");
  const [chatLang, setChatLang] = useState<Lang>(lang);
  const [question, setQuestion] = useState("");
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [aiConfigured, setAiConfigured] = useState<boolean | null>(null);
  const [quota, setQuota] = useState<{ usedToday: number; dailyLimit: number; remainingToday: number } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const subjChapters = chapters.filter((c) => c.subject_id === subjectId);

  useEffect(() => {
    if (subjChapters.length > 0 && !subjChapters.some((c) => c.id === chapterId)) {
      setChapterId(subjChapters[0].id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subjectId]);

  useEffect(() => {
    fetch("/api/ai/doubt")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) {
          setAiConfigured(Boolean(d.aiConfigured));
          setQuota({
            usedToday: d.usedToday,
            dailyLimit: d.dailyLimit,
            remainingToday: d.remainingToday,
          });
        }
      });
  }, []);

  async function submitQuestion() {
    const trimmed = question.trim();
    if (!trimmed || loading) return;
    setError(null);
    setLoading(true);
    setMessages((prev) => [...prev, { role: "user", text: trimmed }]);
    setQuestion("");

    try {
      const res = await fetch("/api/ai/doubt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subjectId,
          chapterId,
          lang: chatLang,
          question: trimmed,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to get AI response.");
      } else {
        setMessages((prev) => [...prev, { role: "assistant", text: data.reply }]);
        setQuota({
          usedToday: data.usedToday,
          dailyLimit: data.dailyLimit,
          remainingToday: data.remainingToday,
        });
      }
    } catch {
      setError("Network error while contacting AI server.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }} className="animate-enter">
      <div className="glass-card" style={{ padding: 14 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <h1 style={{ margin: 0, fontSize: 18, fontWeight: 800, display: "flex", alignItems: "center", gap: 6 }}>
            <Sparkles size={18} color="#f59e0b" />
            {lang === "hi" ? "AI शंका समाधान (Ask Doubt)" : "Ask Doubt (Class 10 AI)"}
          </h1>
          {quota ? (
            <span style={{ fontSize: 11, color: "#fcd34d", background: "var(--accent-amber-soft)", padding: "4px 8px", borderRadius: 999 }}>
              {quota.remainingToday}/{quota.dailyLimit} left today
            </span>
          ) : null}
        </div>

        <p style={{ margin: "6px 0 10px", fontSize: 12, color: "var(--text-secondary)" }}>
          {lang === "hi"
            ? "कक्षा 10 स्तर पर चरण-दर-चरण हल और बोर्ड परीक्षा में उत्तर लिखने का तरीका जानें।"
            : "Step-by-step Class 10 explanations + how to write a full-marks BSEB board answer."}
        </p>

        {aiConfigured === false ? (
          <div
            role="alert"
            style={{
              padding: 10,
              borderRadius: 10,
              background: "rgba(245, 158, 11, 0.14)",
              border: "1px solid var(--border-accent)",
              fontSize: 12,
              color: "#fde68a",
              display: "flex",
              gap: 8,
              marginBottom: 10,
            }}
          >
            <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 2 }} />
            <span>
              Server API key not configured yet. Add <code>OPENAI_API_KEY</code> (or <code>AI_GATEWAY_API_KEY</code> /{" "}
              <code>GEMINI_API_KEY</code>) in server environment variables to activate live AI answers.
            </span>
          </div>
        ) : null}

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 8 }}>
          <div>
            <label htmlFor="ai-subj" className="field-label" style={{ fontSize: 11 }}>Subject</label>
            <select
              id="ai-subj"
              className="field-select"
              style={{ minHeight: 40, padding: "6px 8px", fontSize: 13 }}
              value={subjectId}
              onChange={(e) => setSubjectId(e.target.value)}
            >
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {chatLang === "hi" ? s.name_hi : s.name_en}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="ai-lang" className="field-label" style={{ fontSize: 11 }}>Answer Language</label>
            <select
              id="ai-lang"
              className="field-select"
              style={{ minHeight: 40, padding: "6px 8px", fontSize: 13 }}
              value={chatLang}
              onChange={(e) => setChatLang(e.target.value as Lang)}
            >
              <option value="en">English</option>
              <option value="hi">हिन्दी (Hindi)</option>
            </select>
          </div>
        </div>

        <div className="field-group">
          <label htmlFor="ai-chap" className="field-label" style={{ fontSize: 11 }}>Chapter</label>
          <select
            id="ai-chap"
            className="field-select"
            style={{ minHeight: 40, padding: "6px 8px", fontSize: 13 }}
            value={chapterId}
            onChange={(e) => setChapterId(e.target.value)}
          >
            {subjChapters.map((c) => (
              <option key={c.id} value={c.id}>
                Ch {c.chapter_number}: {chatLang === "hi" ? c.title_hi : c.title_en}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Chat Messages */}
      <div
        className="glass-card"
        style={{
          padding: 12,
          minHeight: 220,
          maxHeight: 360,
          overflowY: "auto",
          display: "flex",
          flexDirection: "column",
          gap: 10,
        }}
        aria-live="polite"
      >
        {messages.length === 0 ? (
          <div style={{ color: "var(--text-muted)", fontSize: 13, textAlign: "center", margin: "auto" }}>
            {chatLang === "hi"
              ? "कोई भी प्रश्न पूछें — जैसे 'सिद्ध करें कि √5 एक अपरिमेय संख्या है'।"
              : "Ask any Class 10 doubt — e.g. 'Prove that sqrt(5) is irrational for 5 marks'."}
          </div>
        ) : (
          messages.map((m, idx) => (
            <div
              key={idx}
              style={{
                alignSelf: m.role === "user" ? "flex-end" : "flex-start",
                maxWidth: "90%",
                padding: "10px 12px",
                borderRadius: 12,
                background:
                  m.role === "user" ? "rgba(245, 158, 11, 0.2)" : "rgba(15, 23, 42, 0.88)",
                border:
                  m.role === "user"
                    ? "1px solid rgba(245, 158, 11, 0.45)"
                    : "1px solid var(--border-subtle)",
                fontSize: 13,
                lineHeight: 1.55,
                whiteSpace: "pre-wrap",
              }}
            >
              {m.text}
            </div>
          ))
        )}
      </div>

      {error ? (
        <div
          role="alert"
          style={{
            padding: 10,
            borderRadius: 10,
            background: "var(--accent-rose-soft)",
            border: "1px solid rgba(244, 63, 94, 0.4)",
            fontSize: 12,
            color: "#fecdd3",
          }}
        >
          {error}
        </div>
      ) : null}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          submitQuestion();
        }}
        style={{ display: "flex", gap: 8 }}
      >
        <input
          className="field-input"
          placeholder={
            chatLang === "hi" ? "अपना प्रश्न लिखें..." : "Type your BSEB Class 10 doubt..."
          }
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              submitQuestion();
            }
          }}
          disabled={loading}
        />
        <button type="submit" disabled={loading || !question.trim()} className="btn-primary" style={{ minWidth: 52 }}>
          <Send size={17} />
        </button>
      </form>
    </div>
  );
}
