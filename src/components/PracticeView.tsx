"use client";

import { useEffect, useState } from "react";
import { ArrowLeft, CheckCircle2, RotateCcw, XCircle, BookOpen, RefreshCw } from "lucide-react";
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
}

interface SetAnswerRecord {
  question: PracticeQuestion;
  selectedIndex: number;
  isCorrect: boolean;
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
  const [mode, setMode] = useState<"next10" | "retry">("next10");
  const [chapter, setChapter] = useState<ChapterInfo | null>(null);
  const [stats, setStats] = useState<ChapterStats | null>(null);
  const [questions, setQuestions] = useState<PracticeQuestion[]>([]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [setHistory, setSetHistory] = useState<SetAnswerRecord[]>([]);
  const [showCheckpoint, setShowCheckpoint] = useState(false);
  const [loading, setLoading] = useState(true);

  async function loadSet(targetMode: "next10" | "retry") {
    setLoading(true);
    setShowCheckpoint(false);
    setSetHistory([]);
    setCurrentIdx(0);
    setSelectedIdx(null);
    try {
      const res = await fetch(`/api/practice/${chapterId}?mode=${targetMode}`);
      const data = await res.json();
      setChapter(data.chapter);
      setStats(data.stats);
      setQuestions(data.questions || []);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadSet(mode);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chapterId, mode]);

  async function handleSelectOption(optIdx: number) {
    if (selectedIdx !== null || submitting) return;
    const q = questions[currentIdx];
    if (!q) return;

    setSelectedIdx(optIdx);
    setSubmitting(true);
    try {
      const res = await fetch(`/api/practice/${chapterId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ questionId: q.id, selectedIndex: optIdx }),
      });
      const data = await res.json();
      const isCorrect = Boolean(data.is_correct);
      if (data.stats) {
        setStats((prev) => (prev ? { ...prev, ...data.stats } : prev));
      }
      setSetHistory((prev) => [...prev, { question: q, selectedIndex: optIdx, isCorrect }]);
      onProgressUpdated();
    } finally {
      setSubmitting(false);
    }
  }

  function handleNext() {
    if (currentIdx + 1 >= questions.length) {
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

        {/* Mode switcher: Practice 10 vs Retry Wrong Answers */}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginTop: 12 }}>
          <button
            type="button"
            onClick={() => {
              if (mode === "next10") loadSet("next10");
              else setMode("next10");
            }}
            className={mode === "next10" ? "btn-primary" : "btn-secondary"}
            style={{ minHeight: 42, fontSize: 13 }}
          >
            <BookOpen size={15} />
            {t.practiceNow}
          </button>
          <button
            type="button"
            disabled={stats.retry_count === 0}
            onClick={() => {
              if (mode === "retry") loadSet("retry");
              else setMode("retry");
            }}
            className={mode === "retry" ? "btn-primary" : "btn-secondary"}
            style={{ minHeight: 42, fontSize: 13 }}
          >
            <RotateCcw size={15} />
            {t.retryWrong} ({stats.retry_count})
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

      {/* Retry empty */}
      {stats.total_published > 0 && mode === "retry" && questions.length === 0 ? (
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
                      {lang === "hi" ? `कुल प्रगति: ${stats.answered_count}/${stats.total_published}` : `Total: ${stats.answered_count}/${stats.total_published}`}
                    </p>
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
      {!showCheckpoint && questions.length > 0 && questions[currentIdx] ? (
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
