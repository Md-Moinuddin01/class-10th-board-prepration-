"use client";

import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  History,
  RefreshCw,
  RotateCcw,
  XCircle,
} from "lucide-react";
import { Lang, UI_TEXT } from "@/lib/i18n";
import { ProgressRing } from "./ProgressRing";

interface PracticeQuestion {
  id: string;
  question_en: string;
  question_hi: string;
  options_en: string[];
  options_hi: string[];
  correct_index: number;
  explanation_en: string;
  explanation_hi: string;
}

interface ChapterInfo {
  id: string;
  chapter_number: number;
  title_en: string;
  title_hi: string;
  subject_name_en: string;
  subject_name_hi: string;
  section_en: string;
  section_hi: string;
}

interface ChapterStats {
  total_published: number;
  target_mcq_count: number;
  answered_count: number;
  correct_count: number;
  retry_count: number;
  is_completed: boolean;
  all_completed?: boolean;
}

interface SetAnswerRecord {
  question: PracticeQuestion;
  selectedIndex: number;
  isCorrect: boolean;
}

interface HistorySessionItem {
  questionId: string;
  question_en: string;
  question_hi: string;
  options_en: string[];
  options_hi: string[];
  correct_index: number;
  selected_index: number;
  is_correct: boolean;
  explanation_en: string;
  explanation_hi: string;
}

interface HistorySession {
  id: string;
  mode: "next10" | "retry";
  total_questions: number;
  correct_count: number;
  wrong_count: number;
  items: HistorySessionItem[];
  completed_at: string;
}

export function PracticeView({
  chapterId,
  lang,
  onBack,
  onProgressUpdated,
}: {
  chapterId: string;
  lang: Lang;
  onBack: () => void;
  onProgressUpdated: () => void;
}) {
  const t = UI_TEXT[lang];
  const [mode, setMode] = useState<"next10" | "retry" | "history">("next10");
  const [chapter, setChapter] = useState<ChapterInfo | null>(null);
  const [stats, setStats] = useState<ChapterStats | null>(null);
  const [questions, setQuestions] = useState<PracticeQuestion[]>([]);
  const [pastSessions, setPastSessions] = useState<HistorySession[]>([]);
  const [expandedSessionId, setExpandedSessionId] = useState<string | null>(null);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [setHistory, setSetHistory] = useState<SetAnswerRecord[]>([]);
  const [showCheckpoint, setShowCheckpoint] = useState(false);
  const [sessionSaved, setSessionSaved] = useState(false);
  const [loading, setLoading] = useState(true);
  const sessionIdRef = useRef<string>("");

  async function loadSet(targetMode: "next10" | "retry" | "history") {
    setLoading(true);
    setShowCheckpoint(false);
    setSessionSaved(false);
    setSetHistory([]);
    setCurrentIdx(0);
    setSelectedIdx(null);
    sessionIdRef.current =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `sess-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    try {
      const res = await fetch(`/api/practice/${chapterId}?mode=${targetMode}`);
      const data = await res.json();
      setChapter(data.chapter);
      setStats(data.stats);
      setQuestions(data.questions || []);
      setPastSessions(data.history || []);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadSet(mode);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chapterId, mode]);

  async function persistCompletedSession(records: SetAnswerRecord[], sessionMode: "next10" | "retry") {
    if (records.length === 0) return;
    try {
      const res = await fetch(`/api/practice/${chapterId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "complete_session",
          sessionId: sessionIdRef.current,
          mode: sessionMode,
          items: records.map((r) => ({
            questionId: r.question.id,
            question_en: r.question.question_en,
            question_hi: r.question.question_hi,
            options_en: r.question.options_en,
            options_hi: r.question.options_hi,
            correct_index: r.question.correct_index,
            selected_index: r.selectedIndex,
            is_correct: r.isCorrect,
            explanation_en: r.question.explanation_en,
            explanation_hi: r.question.explanation_hi,
          })),
        }),
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.history)) {
          setPastSessions(data.history);
        }
        setSessionSaved(true);
      }
    } catch {
      // non-fatal; retryable when View Score clicked
    }
  }

  async function handleSelectOption(optIdx: number) {
    if (selectedIdx !== null || mode === "history") return;
    const q = questions[currentIdx];
    if (!q) return;

    // Instant 0ms UI feedback using verified question data while persisting in background
    const isCorrect = optIdx === q.correct_index;
    setSelectedIdx(optIdx);
    const nextRecords = [...setHistory, { question: q, selectedIndex: optIdx, isCorrect }];
    setSetHistory(nextRecords);
    setStats((prev) =>
      prev
        ? {
            ...prev,
            answered_count: mode === "next10" ? prev.answered_count + 1 : prev.answered_count,
            correct_count:
              mode === "next10" && isCorrect ? prev.correct_count + 1 : prev.correct_count,
            retry_count:
              mode === "next10"
                ? prev.retry_count + (isCorrect ? 0 : 1)
                : Math.max(0, prev.retry_count - (isCorrect ? 1 : 0)),
          }
        : prev
    );

    setSubmitting(true);
    try {
      const res = await fetch(`/api/practice/${chapterId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ questionId: q.id, selectedIndex: optIdx }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.stats) {
          setStats((prev) => (prev ? { ...prev, ...data.stats } : prev));
        }
      }

      if (nextRecords.length >= questions.length) {
        await persistCompletedSession(nextRecords, mode);
      }
      onProgressUpdated();
    } finally {
      setSubmitting(false);
    }
  }

  async function handleNext() {
    if (currentIdx + 1 >= questions.length) {
      if (!sessionSaved && setHistory.length > 0 && mode !== "history") {
        await persistCompletedSession(setHistory, mode);
      }
      setShowCheckpoint(true);
    } else {
      setCurrentIdx((i) => i + 1);
      setSelectedIdx(null);
    }
  }

  async function toggleChapterComplete() {
    if (!stats) return;
    const nextVal = !stats.is_completed;
    const res = await fetch(`/api/practice/${chapterId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "toggle_complete", is_completed: nextVal }),
    });
    if (res.ok) {
      setStats({ ...stats, is_completed: nextVal });
      onProgressUpdated();
    }
  }

  async function handleResetProgress() {
    setLoading(true);
    try {
      await fetch(`/api/practice/${chapterId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reset_progress" }),
      });
      onProgressUpdated();
      await loadSet("next10");
    } finally {
      setLoading(false);
    }
  }

  if (loading) {
    return (
      <div className="glass-card animate-enter" style={{ textAlign: "center", padding: 32 }}>
        <p style={{ margin: 0, color: "var(--text-secondary)" }}>
          {lang === "hi" ? "प्रश्न लोड हो रहे हैं..." : "Loading verified questions..."}
        </p>
      </div>
    );
  }

  if (!chapter || !stats) {
    return (
      <div className="glass-card">
        <button type="button" onClick={onBack} className="btn-secondary">
          <ArrowLeft size={18} /> {t.backToChapter}
        </button>
      </div>
    );
  }

  const chapterTitle = lang === "hi" ? chapter.title_hi : chapter.title_en;
  const subjectName = lang === "hi" ? chapter.subject_name_hi : chapter.subject_name_en;
  const accuracy =
    stats.answered_count > 0 ? Math.round((stats.correct_count / stats.answered_count) * 100) : 0;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }} className="animate-enter">
      {/* Chapter Header & Real Count */}
      <div className="glass-card" style={{ padding: 14 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <button
            type="button"
            onClick={onBack}
            className="btn-ghost"
            style={{ minHeight: 40, padding: "6px 10px", fontSize: 13 }}
          >
            <ArrowLeft size={16} /> {t.backToChapter}
          </button>

          <button
            type="button"
            onClick={toggleChapterComplete}
            className={stats.is_completed ? "btn-primary" : "btn-secondary"}
            style={{ minHeight: 40, padding: "6px 12px", fontSize: 12 }}
          >
            <CheckCircle2 size={15} />
            {stats.is_completed ? t.completedBadge : t.markComplete}
          </button>
        </div>

        <div style={{ marginTop: 10 }}>
          <div style={{ fontSize: 12, color: "var(--accent-amber)", fontWeight: 700 }}>
            {subjectName} • Ch {chapter.chapter_number}
          </div>
          <h1 style={{ margin: "2px 0 8px", fontSize: 18, fontWeight: 800 }}>{chapterTitle}</h1>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, fontSize: 12, color: "var(--text-secondary)" }}>
            <span style={{ background: "rgba(255,255,255,0.06)", padding: "4px 8px", borderRadius: 8 }}>
              {stats.total_published} / {stats.target_mcq_count}{" "}
              {lang === "hi" ? "प्रकाशित MCQ" : "Published MCQs"}
            </span>
            <span style={{ background: "rgba(16,185,129,0.14)", color: "#6ee7b7", padding: "4px 8px", borderRadius: 8 }}>
              {stats.answered_count} {lang === "hi" ? "हल किए" : "Solved"} • {accuracy}%
            </span>
            {stats.retry_count > 0 ? (
              <span style={{ background: "rgba(244,63,94,0.15)", color: "#fda4af", padding: "4px 8px", borderRadius: 8 }}>
                {stats.retry_count} {lang === "hi" ? "गलत लंबित" : "Wrong to Retry"}
              </span>
            ) : null}
          </div>
        </div>

        {/* Mode switcher: Practice 10 | Retry Wrong | History */}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 6, marginTop: 12 }}>
          <button
            type="button"
            onClick={() => {
              if (mode === "next10") loadSet("next10");
              else setMode("next10");
            }}
            className={mode === "next10" ? "btn-primary" : "btn-secondary"}
            style={{ minHeight: 42, fontSize: 12, padding: "6px 8px" }}
          >
            <BookOpen size={14} />
            <span>{lang === "hi" ? "अभ्यास" : "Practice"}</span>
          </button>
          <button
            type="button"
            disabled={stats.retry_count === 0}
            onClick={() => {
              if (mode === "retry") loadSet("retry");
              else setMode("retry");
            }}
            className={mode === "retry" ? "btn-primary" : "btn-secondary"}
            style={{ minHeight: 42, fontSize: 12, padding: "6px 8px" }}
          >
            <RotateCcw size={14} />
            <span>{lang === "hi" ? "गलत" : "Retry"} ({stats.retry_count})</span>
          </button>
          <button
            type="button"
            onClick={() => {
              if (mode === "history") loadSet("history");
              else setMode("history");
            }}
            className={mode === "history" ? "btn-primary" : "btn-secondary"}
            style={{ minHeight: 42, fontSize: 12, padding: "6px 8px" }}
          >
            <History size={14} />
            <span>{lang === "hi" ? "इतिहास" : "History"} ({pastSessions.length})</span>
          </button>
        </div>
      </div>

      {/* Empty chapter notice if 0 published MCQs */}
      {stats.total_published === 0 ? (
        <div className="glass-card" style={{ textAlign: "center", padding: 24 }}>
          <p style={{ margin: "0 0 8px", fontWeight: 700, fontSize: 16 }}>
            {lang === "hi"
              ? "इस अध्याय में अभी 0 प्रकाशित प्रश्न हैं।"
              : "0 published MCQs in this chapter yet."}
          </p>
          <p style={{ margin: 0, fontSize: 13, color: "var(--text-secondary)" }}>
            {lang === "hi"
              ? "Admin पेज से 20-20 के बैच में प्रश्न जोड़ें और जांच के बाद प्रकाशित करें।"
              : "Add or import batches of 20 questions via the Admin page and publish after checking answers."}
          </p>
        </div>
      ) : null}

      {/* History Tab */}
      {mode === "history" ? (
        <section className="glass-card animate-enter" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>
            {lang === "hi" ? "पूर्ण 10-प्रश्न अभ्यास इतिहास" : "Completed 10-MCQ Session History"}
          </h2>
          {pastSessions.length === 0 ? (
            <p style={{ margin: 0, fontSize: 13, color: "var(--text-secondary)" }}>
              {lang === "hi"
                ? "10 प्रश्नों का एक सेट पूरा करने पर आपका परिणाम और उत्तर यहाँ इतिहास में सेव होंगे।"
                : "Complete a 10-question practice set to see your saved results and question review here."}
            </p>
          ) : (
            pastSessions.map((sess, sIdx) => {
              const pct = sess.total_questions > 0
                ? Math.round((sess.correct_count / sess.total_questions) * 100)
                : 0;
              const isOpen = expandedSessionId === sess.id;
              return (
                <div
                  key={sess.id}
                  style={{
                    padding: 12,
                    borderRadius: 14,
                    background: "rgba(15, 23, 42, 0.85)",
                    border: "1px solid var(--border-subtle)",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                    <div>
                      <div style={{ fontSize: 14, fontWeight: 700, color: "#f8fafc" }}>
                        {lang === "hi" ? `सेट #${pastSessions.length - sIdx}` : `Set #${pastSessions.length - sIdx}`}{" "}
                        •{" "}
                        <span style={{ color: pct >= 70 ? "#6ee7b7" : "#fcd34d" }}>
                          {sess.correct_count}/{sess.total_questions} ({pct}%)
                        </span>
                      </div>
                      <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 2 }}>
                        {sess.mode === "retry"
                          ? lang === "hi" ? "गलत उत्तर अभ्यास" : "Retry Set"
                          : lang === "hi" ? "नए 10 MCQ" : "New 10-MCQ Set"}{" "}
                        • {sess.wrong_count} {lang === "hi" ? "गलतियाँ" : "mistakes"} •{" "}
                        {new Date(sess.completed_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setExpandedSessionId(isOpen ? null : sess.id)}
                      className="btn-secondary"
                      style={{ minHeight: 34, padding: "4px 10px", fontSize: 11 }}
                    >
                      {isOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                      <span>{isOpen ? (lang === "hi" ? "बंद करें" : "Hide") : (lang === "hi" ? "देखें" : "Review")}</span>
                    </button>
                  </div>

                  {isOpen ? (
                    <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 10 }}>
                      {sess.items.map((item, idx) => {
                        const qText = lang === "hi" ? item.question_hi : item.question_en;
                        const opts = lang === "hi" ? item.options_hi : item.options_en;
                        const exp = lang === "hi" ? item.explanation_hi : item.explanation_en;
                        return (
                          <div
                            key={`${sess.id}-${item.questionId}-${idx}`}
                            style={{
                              padding: 10,
                              borderRadius: 10,
                              background: "rgba(255,255,255,0.03)",
                              border: item.is_correct
                                ? "1px solid rgba(16, 185, 129, 0.3)"
                                : "1px solid rgba(244, 63, 94, 0.35)",
                              fontSize: 12,
                            }}
                          >
                            <div style={{ fontWeight: 700, marginBottom: 4 }}>
                              {idx + 1}. {qText}
                            </div>
                            <div style={{ color: item.is_correct ? "#6ee7b7" : "#fda4af" }}>
                              {item.is_correct ? "✓" : "✗"}{" "}
                              {lang === "hi" ? "आपका उत्तर:" : "Your answer:"}{" "}
                              {opts[item.selected_index] ?? "—"}
                            </div>
                            {!item.is_correct ? (
                              <div style={{ color: "#6ee7b7", marginTop: 2 }}>
                                ✓ {lang === "hi" ? "सही उत्तर:" : "Correct:"}{" "}
                                {opts[item.correct_index] ?? "—"}
                              </div>
                            ) : null}
                            <div style={{ color: "var(--text-secondary)", marginTop: 4 }}>{exp}</div>
                          </div>
                        );
                      })}
                    </div>
                  ) : null}
                </div>
              );
            })
          )}
        </section>
      ) : null}

      {/* All chapter MCQs completed without repeating */}
      {stats.total_published > 0 && mode === "next10" && !showCheckpoint && questions.length === 0 ? (
        <div className="glass-card" style={{ textAlign: "center", padding: 24 }}>
          <CheckCircle2 size={36} color="#10b981" style={{ marginBottom: 8 }} />
          <h2 style={{ margin: "0 0 6px", fontSize: 18 }}>
            {lang === "hi"
              ? `सभी ${stats.total_published} प्रश्न पूरे हो चुके हैं!`
              : `All ${stats.total_published} MCQs Completed!`}
          </h2>
          <p style={{ margin: "0 0 16px", fontSize: 13, color: "var(--text-secondary)" }}>
            {lang === "hi"
              ? "पूरे किए गए प्रश्न दोबारा नहीं दोहराए जाते। आप इतिहास देख सकते हैं या गलत प्रश्नों का अभ्यास कर सकते हैं।"
              : "Completed questions do not repeat across reloads. You can review History, retry wrong answers, or reset to practice again."}
          </p>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <button type="button" onClick={() => setMode("history")} className="btn-primary">
              <History size={16} />
              {lang === "hi" ? `इतिहास देखें (${pastSessions.length})` : `View History (${pastSessions.length})`}
            </button>
            {stats.retry_count > 0 ? (
              <button type="button" onClick={() => setMode("retry")} className="btn-secondary">
                <RotateCcw size={16} />
                {t.retryWrongBtn} ({stats.retry_count})
              </button>
            ) : null}
            <button type="button" onClick={handleResetProgress} className="btn-ghost" style={{ fontSize: 12 }}>
              <RefreshCw size={14} />
              {lang === "hi" ? "अध्याय अभ्यास रीसेट करें" : "Reset Chapter Practice to Start Over"}
            </button>
          </div>
        </div>
      ) : null}

      {/* Retry empty */}
      {stats.total_published > 0 && mode === "retry" && !showCheckpoint && questions.length === 0 ? (
        <div className="glass-card" style={{ textAlign: "center", padding: 24 }}>
          <CheckCircle2 size={34} color="#10b981" style={{ marginBottom: 8 }} />
          <p style={{ margin: "0 0 12px", fontWeight: 700 }}>
            {lang === "hi" ? "दोहराने के लिए कोई गलत उत्तर शेष नहीं!" : "All wrong answers cleared!"}
          </p>
          <button type="button" onClick={() => setMode("next10")} className="btn-primary">
            {t.continueNext10}
          </button>
        </div>
      ) : null}

      {/* 10-Question Checkpoint Screen */}
      {showCheckpoint ? (
        <section className="glass-card animate-enter" aria-labelledby="checkpoint-heading">
          {(() => {
            const setCorrect = setHistory.filter((h) => h.isCorrect).length;
            const setTotal = setHistory.length;
            const pct = setTotal > 0 ? Math.round((setCorrect / setTotal) * 100) : 0;
            const mistakes = setHistory.filter((h) => !h.isCorrect);

            return (
              <>
                <div style={{ display: "flex", alignItems: "center", gap: 16, marginBottom: 16 }}>
                  <ProgressRing
                    value={pct}
                    size={88}
                    color={pct >= 70 ? "#10b981" : "#f59e0b"}
                    label={`${setCorrect}/${setTotal}`}
                    sublabel={`${pct}%`}
                  />
                  <div>
                    <h2 id="checkpoint-heading" style={{ margin: "0 0 4px", fontSize: 19 }}>
                      {t.checkpointTitle}
                    </h2>
                    <p style={{ margin: 0, fontSize: 13, color: "var(--text-secondary)" }}>
                      {t.checkpointScore}: {setCorrect} / {setTotal} •{" "}
                      {lang === "hi"
                        ? `कुल प्रगति: ${stats.answered_count}/${stats.total_published}`
                        : `Total: ${stats.answered_count}/${stats.total_published}`}
                    </p>
                    {sessionSaved ? (
                      <div style={{ marginTop: 4, fontSize: 11, color: "#6ee7b7", fontWeight: 700 }}>
                        ✓ {lang === "hi" ? "इतिहास में सेव हो गया (दोहराया नहीं जाएगा)" : "Saved to History (won't repeat)"}
                      </div>
                    ) : null}
                  </div>
                </div>

                <h3 style={{ margin: "0 0 10px", fontSize: 15, color: "#fda4af" }}>
                  {t.mistakesThisSet} ({mistakes.length})
                </h3>

                {mistakes.length === 0 ? (
                  <p style={{ margin: "0 0 16px", color: "#6ee7b7", fontSize: 14 }}>{t.noMistakesSet}</p>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 10, marginBottom: 16 }}>
                    {mistakes.map((m, i) => {
                      const qText = lang === "hi" ? m.question.question_hi : m.question.question_en;
                      const opts = lang === "hi" ? m.question.options_hi : m.question.options_en;
                      const exp = lang === "hi" ? m.question.explanation_hi : m.question.explanation_en;
                      return (
                        <div
                          key={m.question.id}
                          style={{
                            padding: 12,
                            borderRadius: 12,
                            background: "rgba(15, 23, 42, 0.85)",
                            border: "1px solid rgba(244, 63, 94, 0.35)",
                          }}
                        >
                          <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 6 }}>
                            {i + 1}. {qText}
                          </div>
                          <div style={{ fontSize: 12, color: "#fda4af", marginBottom: 3 }}>
                            ✗ {lang === "hi" ? "आपका उत्तर:" : "Your answer:"} {opts[m.selectedIndex]}
                          </div>
                          <div style={{ fontSize: 12, color: "#6ee7b7", marginBottom: 4 }}>
                            ✓ {lang === "hi" ? "सही उत्तर:" : "Correct:"} {opts[m.question.correct_index]}
                          </div>
                          <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>{exp}</div>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  <button
                    type="button"
                    onClick={() => loadSet(mode)}
                    className="btn-primary"
                  >
                    <RefreshCw size={16} />
                    {mode === "retry" ? t.retryWrongBtn : t.continueNext10}
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode("history")}
                    className="btn-secondary"
                  >
                    <History size={16} />
                    {lang === "hi" ? `इतिहास देखें (${pastSessions.length})` : `View History (${pastSessions.length})`}
                  </button>
                  {stats.retry_count > 0 && mode !== "retry" ? (
                    <button
                      type="button"
                      onClick={() => setMode("retry")}
                      className="btn-secondary"
                    >
                      <RotateCcw size={16} />
                      {t.retryWrongBtn} ({stats.retry_count})
                    </button>
                  ) : null}
                </div>
              </>
            );
          })()}
        </section>
      ) : null}

      {/* Active Question Card */}
      {mode !== "history" && !showCheckpoint && questions.length > 0 && questions[currentIdx] ? (
        <section className="glass-card animate-enter" aria-live="polite">
          {(() => {
            const q = questions[currentIdx];
            const qText = lang === "hi" ? q.question_hi : q.question_en;
            const opts = lang === "hi" ? q.options_hi : q.options_en;
            const exp = lang === "hi" ? q.explanation_hi : q.explanation_en;
            const isAnswered = selectedIdx !== null;

            return (
              <>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    marginBottom: 10,
                    fontSize: 12,
                    color: "var(--text-secondary)",
                  }}
                >
                  <span>
                    {t.questionProgress} {currentIdx + 1} / {questions.length}
                  </span>
                  <span>
                    {lang === "hi" ? "सेट स्कोर:" : "Set Score:"}{" "}
                    {setHistory.filter((h) => h.isCorrect).length}/{setHistory.length}
                  </span>
                </div>

                {/* Lightweight progress bar */}
                <div
                  style={{
                    height: 6,
                    borderRadius: 999,
                    background: "rgba(148,163,184,0.2)",
                    overflow: "hidden",
                    marginBottom: 14,
                  }}
                >
                  <div
                    style={{
                      height: "100%",
                      width: `${((currentIdx + (isAnswered ? 1 : 0)) / questions.length) * 100}%`,
                      background: "linear-gradient(90deg, #f59e0b, #10b981)",
                      transition: "width 220ms ease",
                    }}
                  />
                </div>

                <h2 style={{ margin: "0 0 14px", fontSize: 17, lineHeight: 1.45, fontWeight: 700 }}>
                  {qText}
                </h2>

                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  {opts.map((opt, idx) => {
                    const isThisSelected = selectedIdx === idx;
                    const isThisCorrect = idx === q.correct_index;

                    let bg = "rgba(15, 23, 42, 0.85)";
                    let border = "1px solid var(--border-subtle)";
                    let textCol = "var(--text-primary)";

                    if (isAnswered) {
                      if (isThisCorrect) {
                        bg = "rgba(16, 185, 129, 0.2)";
                        border = "1px solid #10b981";
                        textCol = "#ecfdf5";
                      } else if (isThisSelected) {
                        bg = "rgba(244, 63, 94, 0.2)";
                        border = "1px solid #f43f5e";
                        textCol = "#fff1f2";
                      }
                    }

                    return (
                      <button
                        key={idx}
                        type="button"
                        disabled={isAnswered || submitting}
                        onClick={() => handleSelectOption(idx)}
                        style={{
                          minHeight: 50,
                          padding: "12px 14px",
                          borderRadius: 12,
                          background: bg,
                          border,
                          color: textCol,
                          textAlign: "left",
                          fontFamily: "inherit",
                          fontSize: 15,
                          fontWeight: 500,
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 10,
                          cursor: isAnswered ? "default" : "pointer",
                        }}
                      >
                        <span>
                          <strong style={{ marginRight: 8, color: "var(--accent-amber)" }}>
                            {String.fromCharCode(65 + idx)}.
                          </strong>
                          {opt}
                        </span>
                        {isAnswered && isThisCorrect ? (
                          <CheckCircle2 size={18} color="#10b981" style={{ flexShrink: 0 }} />
                        ) : null}
                        {isAnswered && isThisSelected && !isThisCorrect ? (
                          <XCircle size={18} color="#f43f5e" style={{ flexShrink: 0 }} />
                        ) : null}
                      </button>
                    );
                  })}
                </div>

                {isAnswered ? (
                  <div
                    className="animate-enter"
                    style={{
                      marginTop: 14,
                      padding: 12,
                      borderRadius: 12,
                      background:
                        selectedIdx === q.correct_index
                          ? "rgba(16, 185, 129, 0.12)"
                          : "rgba(245, 158, 11, 0.12)",
                      border: "1px solid rgba(148, 163, 184, 0.25)",
                    }}
                  >
                    <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 4 }}>
                      {selectedIdx === q.correct_index
                        ? lang === "hi"
                          ? "सही उत्तर! बहुत बढ़िया"
                          : "Correct Answer!"
                        : lang === "hi"
                        ? "सही व्याख्या:"
                        : "Explanation:"}
                    </div>
                    <p style={{ margin: "0 0 12px", fontSize: 13, lineHeight: 1.5, color: "#e2e8f0" }}>
                      {exp}
                    </p>
                    <button type="button" onClick={handleNext} className="btn-primary" style={{ width: "100%" }}>
                      {currentIdx + 1 >= questions.length
                        ? lang === "hi"
                          ? "10-प्रश्न परिणाम देखें"
                          : "View 10-Question Score"
                        : lang === "hi"
                        ? "अगला प्रश्न →"
                        : "Next Question →"}
                    </button>
                  </div>
                ) : null}
              </>
            );
          })()}
        </section>
      ) : null}
    </div>
  );
}
