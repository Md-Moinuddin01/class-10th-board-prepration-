"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  History,
  Layers,
  RefreshCw,
  RotateCcw,
  XCircle,
} from "lucide-react";
import { Lang, UI_TEXT } from "@/lib/i18n";
import { syncChapterToFirestore } from "@/lib/firestore-sync";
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
  previous_selected?: number | null;
  previous_is_correct?: number | null;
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

interface ChapterSetInfo {
  setNumber: number;
  total: number;
  answered: number;
  correct: number;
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
  mode: "next10" | "retry" | "set";
  total_questions: number;
  correct_count: number;
  wrong_count: number;
  items: HistorySessionItem[];
  completed_at: string;
}

interface AnsweredHistoryItem {
  questionId: string;
  question_en: string;
  question_hi: string;
  options_en: string[];
  options_hi: string[];
  correct_index: number;
  selected_index: number;
  is_correct: boolean;
  needs_retry: boolean;
  explanation_en: string;
  explanation_hi: string;
  updated_at: string;
}

const READY_QUICK_CHAPTERS: Array<{ id: string; en: string; hi: string }> = [
  { id: "math-core-ch-1", en: "Math Ch 1: Real Numbers", hi: "गणित अ. 1: वास्तविक संख्याएँ" },
  { id: "math-core-ch-2", en: "Math Ch 2: Polynomials", hi: "गणित अ. 2: बहुपद" },
  { id: "math-core-ch-3", en: "Math Ch 3: Linear Equations", hi: "गणित अ. 3: रैखिक समीकरण" },
  { id: "math-core-ch-4", en: "Math Ch 4: Quadratic Equations", hi: "गणित अ. 4: द्विघात समीकरण" },
  { id: "math-core-ch-5", en: "Math Ch 5: Arithmetic Progressions", hi: "गणित अ. 5: समांतर श्रेढ़ी" },
  { id: "science-chemistry-ch-1", en: "Chem Ch 1: Chemical Reactions", hi: "रसायन अ. 1: रासायनिक अभिक्रियाएँ" },
  { id: "science-chemistry-ch-2", en: "Chem Ch 2: Acids, Bases & Salts", hi: "रसायन अ. 2: अम्ल, क्षारक एवं लवण" },
];

export function PracticeView({
  chapterId,
  lang,
  onBack,
  onProgressUpdated,
  onSelectChapter,
}: {
  chapterId: string;
  lang: Lang;
  onBack: () => void;
  onProgressUpdated: () => void;
  onSelectChapter?: (nextChapterId: string) => void;
}) {
  const t = UI_TEXT[lang];
  const [mode, setMode] = useState<"next10" | "retry" | "history" | "set">("next10");
  const [activeSetNum, setActiveSetNum] = useState<number>(1);
  const [showSetsDrawer, setShowSetsDrawer] = useState(false);

  const [chapter, setChapter] = useState<ChapterInfo | null>(null);
  const [stats, setStats] = useState<ChapterStats | null>(null);
  const [sets, setSets] = useState<ChapterSetInfo[]>([]);
  const [questions, setQuestions] = useState<PracticeQuestion[]>([]);
  const [pastSessions, setPastSessions] = useState<HistorySession[]>([]);
  const [answeredHistory, setAnsweredHistory] = useState<AnsweredHistoryItem[]>([]);
  const [expandedSessionId, setExpandedSessionId] = useState<string | null>(null);

  const [currentIdx, setCurrentIdx] = useState(0);
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [saveError, setSaveError] = useState<{ questionId: string; optIdx: number; msg: string } | null>(null);
  const [setHistory, setSetHistory] = useState<SetAnswerRecord[]>([]);
  const [showCheckpoint, setShowCheckpoint] = useState(false);
  const [sessionSaved, setSessionSaved] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const sessionIdRef = useRef<string>("");
  const pendingSessionPromiseRef = useRef<Promise<void> | null>(null);
  const pendingAnswerPromiseRef = useRef<Promise<void> | null>(null);

  async function loadSet(targetMode: "next10" | "retry" | "history" | "set", setNum = activeSetNum) {
    setLoading(true);
    setLoadError(null);
    setSaveError(null);
    setShowCheckpoint(false);
    setSessionSaved(false);
    setSetHistory([]);
    setCurrentIdx(0);
    setSelectedIdx(null);
    pendingSessionPromiseRef.current = null;
    pendingAnswerPromiseRef.current = null;
    sessionIdRef.current =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `sess-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    try {
      const qs =
        targetMode === "set"
          ? `?mode=set&set=${Math.max(1, setNum)}`
          : `?mode=${targetMode}`;
      const res = await fetch(`/api/practice/${encodeURIComponent(chapterId)}${qs}`, {
        cache: "no-store",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.chapter) {
        setLoadError(
          data.error ||
            (lang === "hi"
              ? "प्रश्न लोड नहीं हो सके। कृपया पुनः प्रयास करें।"
              : "Could not load chapter MCQs. Please check your connection and try again.")
        );
        return;
      }
      const nextQuestions = (data.questions || []) as PracticeQuestion[];
      setChapter(data.chapter);
      setStats(data.stats);
      setQuestions(nextQuestions);
      setSets(data.sets || []);
      setPastSessions(data.history || []);
      setAnsweredHistory(data.answeredHistory || []);
      if (targetMode === "set") {
        const firstUnattempted = nextQuestions.findIndex(
          (q) => q.previous_selected === null || q.previous_selected === undefined
        );
        if (firstUnattempted > 0) {
          setCurrentIdx(firstUnattempted);
        }
      }
    } catch {
      setLoadError(
        lang === "hi"
          ? "नेटवर्क त्रुटि। कृपया इंटरनेट जांचें और पुनः प्रयास करें।"
          : "Network error while loading questions. Please try again."
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let initialMode: "next10" | "retry" | "history" | "set" = "next10";
    let initialSet = 1;
    if (typeof window !== "undefined") {
      try {
        const raw = window.localStorage.getItem(`jauhar_practice_pos_${chapterId}`);
        if (raw) {
          const parsed = JSON.parse(raw) as { mode?: string; setNum?: number };
          if (
            parsed.mode === "next10" ||
            parsed.mode === "retry" ||
            parsed.mode === "history" ||
            parsed.mode === "set"
          ) {
            initialMode = parsed.mode;
          }
          if (typeof parsed.setNum === "number" && parsed.setNum >= 1) {
            initialSet = parsed.setNum;
          }
        }
      } catch {
        // ignore invalid storage
      }
    }
    setMode(initialMode);
    setActiveSetNum(initialSet);
    setShowSetsDrawer(false);
    loadSet(initialMode, initialSet);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chapterId]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(
        `jauhar_practice_pos_${chapterId}`,
        JSON.stringify({ mode, setNum: activeSetNum })
      );
    } catch {
      // ignore quota
    }
  }, [chapterId, mode, activeSetNum]);

  function switchMode(nextMode: "next10" | "retry" | "history" | "set", setNum = activeSetNum) {
    if (nextMode === "set") {
      setActiveSetNum(setNum);
      setShowSetsDrawer(false);
    }
    setMode(nextMode);
    loadSet(nextMode, setNum);
  }

  async function persistCompletedSession(
    records: SetAnswerRecord[],
    sessionMode: "next10" | "retry" | "set"
  ) {
    if (records.length === 0) return;
    if (pendingSessionPromiseRef.current) {
      await pendingSessionPromiseRef.current;
      return;
    }

    const work = (async () => {
      try {
        const res = await fetch(`/api/practice/${encodeURIComponent(chapterId)}`, {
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
          if (Array.isArray(data.answeredHistory)) {
            setAnsweredHistory(data.answeredHistory);
          }
          if (Array.isArray(data.sets)) {
            setSets(data.sets);
          }
          setSessionSaved(true);
          onProgressUpdated();
          if (stats) {
            syncChapterToFirestore({
              chapterId,
              isCompleted: stats.is_completed,
              answeredCount: stats.answered_count,
              correctCount: stats.correct_count,
              attempts: Array.isArray(data.compactAttempts) ? data.compactAttempts : undefined,
              sessions: Array.isArray(data.history) ? data.history : undefined,
            }).catch(() => {});
          }
        }
      } catch {
        // non-fatal; retryable when View Score clicked
      } finally {
        pendingSessionPromiseRef.current = null;
      }
    })();

    pendingSessionPromiseRef.current = work;
    await work;
  }

  async function saveAnswerWithRetry(questionId: string, optIdx: number): Promise<boolean> {
    const attemptPost = async () => {
      const res = await fetch(`/api/practice/${encodeURIComponent(chapterId)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ questionId, selectedIndex: optIdx }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || `HTTP ${res.status}`);
      }
      const data = await res.json();
      if (data.stats) {
        setStats((prev) => (prev ? { ...prev, ...data.stats } : prev));
      }
      if (Array.isArray(data.answeredHistory)) {
        setAnsweredHistory(data.answeredHistory);
      }
      syncChapterToFirestore({
        chapterId,
        isCompleted: Boolean(data.stats?.all_completed && data.stats?.retry_count === 0) || Boolean(stats?.is_completed),
        answeredCount: data.stats?.answered_count ?? stats?.answered_count ?? 0,
        correctCount: data.stats?.correct_count ?? stats?.correct_count ?? 0,
        attempts: Array.isArray(data.compactAttempts) ? data.compactAttempts : undefined,
      }).catch(() => {});
    };

    try {
      await attemptPost();
      setSaveError(null);
      return true;
    } catch {
      // Automatic quick retry once for flaky mobile connections
      await new Promise((r) => setTimeout(r, 400));
      try {
        await attemptPost();
        setSaveError(null);
        return true;
      } catch (err2) {
        setSaveError({
          questionId,
          optIdx,
          msg:
            err2 instanceof Error
              ? err2.message
              : lang === "hi"
              ? "उत्तर सेव नहीं हो सका।"
              : "Could not save answer to server.",
        });
        return false;
      }
    }
  }

  async function handleSelectOption(optIdx: number) {
    if (selectedIdx !== null || mode === "history") return;
    const q = questions[currentIdx];
    if (!q) return;

    const isCorrect = optIdx === q.correct_index;
    const wasAlreadyAnswered =
      typeof q.previous_selected === "number" && q.previous_selected >= 0;

    setSelectedIdx(optIdx);
    const nextRecords = [...setHistory, { question: q, selectedIndex: optIdx, isCorrect }];
    setSetHistory(nextRecords);

    // Optimistic stats update (reconciled immediately when server responds)
    if (mode === "next10" && !wasAlreadyAnswered) {
      setStats((prev) =>
        prev
          ? {
              ...prev,
              answered_count: prev.answered_count + 1,
              correct_count: isCorrect ? prev.correct_count + 1 : prev.correct_count,
              retry_count: prev.retry_count + (isCorrect ? 0 : 1),
            }
          : prev
      );
    }

    setSubmitting(true);
    const answerWork = (async () => {
      try {
        await saveAnswerWithRetry(q.id, optIdx);
        if (nextRecords.length >= questions.length) {
          await persistCompletedSession(nextRecords, mode);
        }
      } finally {
        setSubmitting(false);
        pendingAnswerPromiseRef.current = null;
      }
    })();

    pendingAnswerPromiseRef.current = answerWork;
    await answerWork;
  }

  async function handleNext() {
    if (currentIdx + 1 >= questions.length) {
      if (pendingAnswerPromiseRef.current) {
        await pendingAnswerPromiseRef.current;
      }
      if (!sessionSaved && setHistory.length > 0 && mode !== "history") {
        await persistCompletedSession(setHistory, mode);
      }
      setShowCheckpoint(true);
      onProgressUpdated();
    } else {
      setSaveError(null);
      setCurrentIdx((i) => i + 1);
      setSelectedIdx(null);
    }
  }

  async function toggleChapterComplete() {
    if (!stats) return;
    const nextVal = !stats.is_completed;
    const res = await fetch(`/api/practice/${encodeURIComponent(chapterId)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "toggle_complete", is_completed: nextVal }),
    });
    if (res.ok) {
      setStats({ ...stats, is_completed: nextVal });
      onProgressUpdated();
      syncChapterToFirestore({
        chapterId,
        isCompleted: nextVal,
        answeredCount: stats.answered_count,
        correctCount: stats.correct_count,
      }).catch(() => {});
    }
  }

  async function handleResetProgress() {
    setLoading(true);
    try {
      await fetch(`/api/practice/${encodeURIComponent(chapterId)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reset_progress" }),
      });
      setAnsweredHistory([]);
      if (typeof window !== "undefined") {
        try {
          window.localStorage.setItem(
            `jauhar_practice_pos_${chapterId}`,
            JSON.stringify({ mode: "next10", setNum: 1 })
          );
        } catch {
          // ignore
        }
      }
      syncChapterToFirestore({
        chapterId,
        isCompleted: false,
        answeredCount: 0,
        correctCount: 0,
        attempts: [],
      }).catch(() => {});
      onProgressUpdated();
      setMode("next10");
      await loadSet("next10", 1);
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

  if (loadError) {
    return (
      <div className="glass-card animate-enter" style={{ padding: 20, display: "flex", flexDirection: "column", gap: 12 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, color: "#fda4af", fontWeight: 700 }}>
          <AlertTriangle size={18} />
          <span>{lang === "hi" ? "लोड करने में समस्या" : "Could Not Load MCQs"}</span>
        </div>
        <p style={{ margin: 0, fontSize: 13, color: "var(--text-secondary)" }}>{loadError}</p>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button type="button" onClick={() => loadSet(mode, activeSetNum)} className="btn-primary">
            <RefreshCw size={16} /> {lang === "hi" ? "पुनः प्रयास करें" : "Retry"}
          </button>
          <button type="button" onClick={onBack} className="btn-secondary">
            <ArrowLeft size={16} /> {t.backToChapter}
          </button>
        </div>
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
            onClick={() => {
              onProgressUpdated();
              onBack();
            }}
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
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, fontSize: 12, color: "var(--text-secondary)" }}>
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

        {/* Mode switcher: Practice | Sets | Retry | History */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 6, marginTop: 12 }}>
          <button
            type="button"
            onClick={() => switchMode("next10")}
            className={mode === "next10" ? "btn-primary" : "btn-secondary"}
            style={{ minHeight: 40, fontSize: 11, padding: "6px 4px", gap: 4 }}
          >
            <BookOpen size={13} />
            <span>{lang === "hi" ? "अभ्यास" : "Next 10"}</span>
          </button>
          <button
            type="button"
            disabled={sets.length === 0}
            onClick={() => setShowSetsDrawer((v) => !v)}
            className={mode === "set" || showSetsDrawer ? "btn-primary" : "btn-secondary"}
            style={{ minHeight: 40, fontSize: 11, padding: "6px 4px", gap: 4 }}
          >
            <Layers size={13} />
            <span>
              {mode === "set"
                ? `${lang === "hi" ? "सेट" : "Set"} ${activeSetNum}`
                : `${lang === "hi" ? "सेट" : "Sets"} (${sets.length})`}
            </span>
          </button>
          <button
            type="button"
            disabled={stats.retry_count === 0}
            onClick={() => switchMode("retry")}
            className={mode === "retry" ? "btn-primary" : "btn-secondary"}
            style={{ minHeight: 40, fontSize: 11, padding: "6px 4px", gap: 4 }}
          >
            <RotateCcw size={13} />
            <span>{lang === "hi" ? "गलत" : "Retry"} ({stats.retry_count})</span>
          </button>
          <button
            type="button"
            onClick={() => switchMode("history")}
            className={mode === "history" ? "btn-primary" : "btn-secondary"}
            style={{ minHeight: 40, fontSize: 11, padding: "6px 4px", gap: 4 }}
          >
            <History size={13} />
            <span>{lang === "hi" ? "इतिहास" : "History"} ({answeredHistory.length})</span>
          </button>
        </div>

        {/* Collapsible 10-MCQ Set Selector */}
        {showSetsDrawer && sets.length > 0 ? (
          <div
            className="animate-enter"
            style={{
              marginTop: 10,
              padding: 10,
              borderRadius: 14,
              background: "rgba(11, 14, 21, 0.9)",
              border: "1px solid var(--border-subtle)",
            }}
          >
            <div style={{ fontSize: 12, fontWeight: 700, color: "var(--text-secondary)", marginBottom: 8 }}>
              {lang === "hi"
                ? "किसी भी 10-प्रश्न सेट को चुनें और अभ्यास करें:"
                : "Jump to any 10-question set:"}
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: 6 }}>
              {sets.map((s) => {
                const isDone = s.answered >= s.total && s.total > 0;
                const isPartial = s.answered > 0 && s.answered < s.total;
                const isCurrent = mode === "set" && activeSetNum === s.setNumber;
                return (
                  <button
                    key={s.setNumber}
                    type="button"
                    onClick={() => switchMode("set", s.setNumber)}
                    style={{
                      minHeight: 42,
                      padding: "4px 2px",
                      borderRadius: 10,
                      border: isCurrent
                        ? "1px solid #ff5a1f"
                        : isDone
                        ? "1px solid rgba(16, 185, 129, 0.55)"
                        : isPartial
                        ? "1px solid rgba(251, 191, 36, 0.55)"
                        : "1px solid var(--border-subtle)",
                      background: isCurrent
                        ? "rgba(255, 90, 31, 0.25)"
                        : isDone
                        ? "rgba(16, 185, 129, 0.16)"
                        : isPartial
                        ? "rgba(251, 191, 36, 0.14)"
                        : "rgba(255, 255, 255, 0.04)",
                      color: "#f8fafc",
                      fontSize: 11,
                      fontWeight: 700,
                      cursor: "pointer",
                      display: "flex",
                      flexDirection: "column",
                      alignItems: "center",
                      justifyContent: "center",
                      lineHeight: 1.2,
                    }}
                  >
                    <span>S{s.setNumber}</span>
                    <span style={{ fontSize: 9, color: isDone ? "#6ee7b7" : "var(--text-muted)" }}>
                      {s.answered}/{s.total}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}
      </div>

      {/* Empty chapter notice if 0 published MCQs */}
      {stats.total_published === 0 ? (
        <div className="glass-card" style={{ padding: 20, display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ textAlign: "center" }}>
            <p style={{ margin: "0 0 6px", fontWeight: 700, fontSize: 16 }}>
              {lang === "hi"
                ? "इस अध्याय में अभी 0 प्रकाशित MCQ हैं।"
                : "0 published MCQs in this chapter yet."}
            </p>
            <p style={{ margin: 0, fontSize: 13, color: "var(--text-secondary)" }}>
              {lang === "hi"
                ? "नीचे दिए गए तैयार अध्यायों में 200-200 जाँचे गए MCQ उपलब्ध हैं:"
                : "Jump straight into a ready 200-MCQ chapter below, or mark this chapter done after textbook revision:"}
            </p>
          </div>

          {onSelectChapter ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {READY_QUICK_CHAPTERS.map((rc) => (
                <button
                  key={rc.id}
                  type="button"
                  onClick={() => onSelectChapter(rc.id)}
                  className="btn-secondary"
                  style={{
                    justifyContent: "space-between",
                    borderRadius: 12,
                    minHeight: 42,
                    padding: "8px 12px",
                    fontSize: 13,
                  }}
                >
                  <span>{lang === "hi" ? rc.hi : rc.en}</span>
                  <span style={{ fontSize: 11, color: "#6ee7b7", fontWeight: 700 }}>200 MCQs →</span>
                </button>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      {/* History Tab */}
      {mode === "history" ? (
        <section className="glass-card animate-enter" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>
            {lang === "hi"
              ? `पूर्ण प्रश्न इतिहास (${answeredHistory.length})`
              : `Completed Question History (${answeredHistory.length})`}
          </h2>
          {pastSessions.length === 0 && answeredHistory.length === 0 ? (
            <p style={{ margin: 0, fontSize: 13, color: "var(--text-secondary)" }}>
              {lang === "hi"
                ? "कोई भी प्रश्न हल करने पर वह तुरंत यहाँ इतिहास में जुड़ जाएगा और दोबारा नहीं आएगा।"
                : "Every question you complete is immediately added here in History and will not repeat in practice."}
            </p>
          ) : null}

          {pastSessions.length > 0 ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: "var(--accent-amber)" }}>
                {lang === "hi"
                  ? `10-प्रश्न सेट परिणाम (${pastSessions.length})`
                  : `Completed 10-MCQ Sets (${pastSessions.length})`}
              </div>
              {pastSessions.map((sess, sIdx) => {
                const pct =
                  sess.total_questions > 0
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
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 14, fontWeight: 700, color: "#f8fafc" }}>
                          {lang === "hi"
                            ? `सेट #${pastSessions.length - sIdx}`
                            : `Set #${pastSessions.length - sIdx}`}{" "}
                          •{" "}
                          <span style={{ color: pct >= 70 ? "#6ee7b7" : "#fcd34d" }}>
                            {sess.correct_count}/{sess.total_questions} ({pct}%)
                          </span>
                        </div>
                        <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 2 }}>
                          {sess.mode === "retry"
                            ? lang === "hi"
                              ? "गलत उत्तर अभ्यास"
                              : "Retry Set"
                            : sess.mode === "set"
                            ? lang === "hi"
                              ? "चयनित सेट"
                              : "Selected Set"
                            : lang === "hi"
                            ? "नए 10 MCQ"
                            : "New 10-MCQ Set"}{" "}
                          • {sess.wrong_count} {lang === "hi" ? "गलतियाँ" : "mistakes"} •{" "}
                          {new Date(sess.completed_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setExpandedSessionId(isOpen ? null : sess.id)}
                        className="btn-secondary"
                        style={{ minHeight: 34, padding: "4px 10px", fontSize: 11, flexShrink: 0 }}
                      >
                        {isOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                        <span>
                          {isOpen ? (lang === "hi" ? "बंद करें" : "Hide") : lang === "hi" ? "देखें" : "Review"}
                        </span>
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
                                overflowWrap: "anywhere",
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
              })}
            </div>
          ) : null}

          {answeredHistory.length > 0 ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: "#bef264" }}>
                {lang === "hi"
                  ? `सभी हल किए गए प्रश्न (${answeredHistory.length})`
                  : `All Answered Questions (${answeredHistory.length})`}
              </div>
              {answeredHistory.map((item, idx) => {
                const qText = lang === "hi" ? item.question_hi : item.question_en;
                const opts = lang === "hi" ? item.options_hi : item.options_en;
                const exp = lang === "hi" ? item.explanation_hi : item.explanation_en;
                return (
                  <div
                    key={`${item.questionId}-${idx}`}
                    style={{
                      padding: 10,
                      borderRadius: 12,
                      background: "rgba(15, 23, 42, 0.78)",
                      border: item.is_correct
                        ? "1px solid rgba(16, 185, 129, 0.3)"
                        : "1px solid rgba(244, 63, 94, 0.35)",
                      fontSize: 12,
                      overflowWrap: "anywhere",
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6, marginBottom: 4 }}>
                      <span style={{ fontSize: 10, color: "var(--text-muted)" }}>
                        #{answeredHistory.length - idx} • {new Date(item.updated_at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST
                      </span>
                      {item.needs_retry ? (
                        <span
                          style={{
                            fontSize: 10,
                            fontWeight: 700,
                            color: "#fda4af",
                            background: "rgba(244, 63, 94, 0.16)",
                            padding: "2px 7px",
                            borderRadius: 999,
                          }}
                        >
                          {lang === "hi" ? "Retry में" : "In Retry"}
                        </span>
                      ) : null}
                    </div>
                    <div style={{ fontWeight: 700, marginBottom: 4, color: "#f8fafc" }}>
                      {qText}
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
              ? "पूरे किए गए प्रश्न दोबारा नहीं दोहराए जाते। आप इतिहास देख सकते हैं, किसी सेट को चुन सकते हैं या गलत प्रश्नों का अभ्यास कर सकते हैं।"
              : "Completed questions do not repeat across reloads. You can review History, pick any Set, retry wrong answers, or reset."}
          </p>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <button type="button" onClick={() => switchMode("history")} className="btn-primary">
              <History size={16} />
              {lang === "hi"
                ? `इतिहास देखें (${pastSessions.length})`
                : `View History (${pastSessions.length})`}
            </button>
            {stats.retry_count > 0 ? (
              <button type="button" onClick={() => switchMode("retry")} className="btn-secondary">
                <RotateCcw size={16} />
                {t.retryWrongBtn} ({stats.retry_count})
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => setShowSetsDrawer(true)}
              className="btn-secondary"
            >
              <Layers size={16} />
              {lang === "hi" ? "कोई भी सेट पुनः अभ्यास करें" : "Re-practice Any 10-MCQ Set"}
            </button>
            <button
              type="button"
              onClick={handleResetProgress}
              className="btn-ghost"
              style={{ fontSize: 12 }}
            >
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
          <button type="button" onClick={() => switchMode("next10")} className="btn-primary">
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
                            overflowWrap: "anywhere",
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
                  {mode === "retry" && stats.retry_count === 0 ? (
                    <button
                      type="button"
                      onClick={() => switchMode("next10")}
                      className="btn-primary"
                    >
                      <RefreshCw size={16} />
                      {t.continueNext10}
                    </button>
                  ) : mode === "set" && activeSetNum < sets.length ? (
                    <button
                      type="button"
                      onClick={() => switchMode("set", activeSetNum + 1)}
                      className="btn-primary"
                    >
                      <RefreshCw size={16} />
                      {lang === "hi"
                        ? `अगला सेट (Set ${activeSetNum + 1}) →`
                        : `Next Set (Set ${activeSetNum + 1}) →`}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => loadSet(mode, activeSetNum)}
                      className="btn-primary"
                    >
                      <RefreshCw size={16} />
                      {mode === "retry" ? `${t.retryWrongBtn} (${stats.retry_count})` : t.continueNext10}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => switchMode("history")}
                    className="btn-secondary"
                  >
                    <History size={16} />
                    {lang === "hi"
                      ? `इतिहास देखें (${pastSessions.length})`
                      : `View History (${pastSessions.length})`}
                  </button>

                  {stats.retry_count > 0 && mode !== "retry" ? (
                    <button
                      type="button"
                      onClick={() => switchMode("retry")}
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
                    gap: 8,
                  }}
                >
                  <span>
                    {mode === "set" ? `Set ${activeSetNum} • ` : ""}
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

                <h2
                  style={{
                    margin: "0 0 14px",
                    fontSize: 17,
                    lineHeight: 1.48,
                    fontWeight: 700,
                    overflowWrap: "anywhere",
                  }}
                >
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
                          borderRadius: 14,
                          background: bg,
                          border,
                          color: textCol,
                          textAlign: "left",
                          fontFamily: "inherit",
                          fontSize: 15,
                          lineHeight: 1.4,
                          fontWeight: 500,
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 10,
                          cursor: isAnswered ? "default" : "pointer",
                          width: "100%",
                        }}
                      >
                        <span style={{ minWidth: 0, overflowWrap: "anywhere" }}>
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

                {saveError && saveError.questionId === q.id ? (
                  <div
                    role="alert"
                    style={{
                      marginTop: 10,
                      padding: 10,
                      borderRadius: 10,
                      background: "rgba(244, 63, 94, 0.14)",
                      border: "1px solid rgba(244, 63, 94, 0.4)",
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 8,
                      fontSize: 12,
                      color: "#fecdd3",
                    }}
                  >
                    <span>
                      {lang === "hi"
                        ? "नेटवर्क के कारण उत्तर सेव नहीं हुआ:"
                        : "Answer not synced:"}{" "}
                      {saveError.msg}
                    </span>
                    <button
                      type="button"
                      onClick={() => saveAnswerWithRetry(saveError.questionId, saveError.optIdx)}
                      className="btn-secondary"
                      style={{ minHeight: 32, padding: "4px 10px", fontSize: 11, flexShrink: 0 }}
                    >
                      {lang === "hi" ? "पुनः सेव करें" : "Retry Save"}
                    </button>
                  </div>
                ) : null}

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
                    <p
                      style={{
                        margin: "0 0 12px",
                        fontSize: 13,
                        lineHeight: 1.5,
                        color: "#e2e8f0",
                        overflowWrap: "anywhere",
                      }}
                    >
                      {exp}
                    </p>
                    <button
                      type="button"
                      disabled={submitting && currentIdx + 1 >= questions.length}
                      onClick={handleNext}
                      className="btn-primary"
                      style={{ width: "100%" }}
                    >
                      {submitting && currentIdx + 1 >= questions.length
                        ? lang === "hi"
                          ? "स्कोर सेव हो रहा है..."
                          : "Saving 10-MCQ Score..."
                        : currentIdx + 1 >= questions.length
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
