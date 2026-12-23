"use client";

import { useEffect, useState } from "react";
import {
  Activity,
  ArrowLeft,
  Bell,
  BookOpen,
  CalendarClock,
  Check,
  CheckCheck,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clock,
  ExternalLink,
  FileText,
  History,
  Pencil,
  Plus,
  Search,
  Send,
  ShieldAlert,
  Sparkles,
  Trash2,
  Upload,
  Users,
  X,
} from "lucide-react";
import { Lang } from "@/lib/i18n";
import { ChapterItem, SubjectItem } from "./SubjectsView";

interface AdminUserRow {
  userId: string;
  name: string;
  email: string;
  role: "student" | "admin";
  secondLanguage?: "sanskrit" | "urdu";
  createdAt: string;
  lastSeenAt: string;
  activeMinutes: number;
  activeSeconds: number;
  loginCount: number;
  openCount: number;
  openTimestamps: string[];
  totalChapters: number;
  completedChapters: number;
  syllabusPct: number;
  totalAnswered: number;
  totalCorrect: number;
  accuracyPct: number;
  studyDaysCount: number;
  pushDevices: number;
  firebaseUid?: string;
  lastTab?: string;
  lastChapterId?: string;
  lastPracticedTitle?: string;
  lastPracticedSubject?: string;
  lastPracticedAt?: string;
}

interface SubjectBreakdownItem {
  subjectId: string;
  name_en: string;
  name_hi: string;
  totalChapters: number;
  completedChapters: number;
  remainingChapters: number;
  totalPublishedMcqs: number;
  answeredCount: number;
  correctCount: number;
  remainingMcqs: number;
  accuracyPct: number;
  status: "completed" | "in_progress" | "remaining";
}

interface ChapterBreakdownItem {
  chapterId: string;
  subjectId: string;
  subjectName: string;
  sectionEn: string;
  chapterNumber: number;
  titleEn: string;
  titleHi: string;
  publishedCount: number;
  answeredCount: number;
  correctCount: number;
  retryCount: number;
  isCompleted: boolean;
  status: "completed" | "in_progress" | "remaining";
}

interface SessionItemDetail {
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

interface RecentSessionSummary {
  id: string;
  chapterId: string;
  chapterTitle: string;
  subjectName: string;
  mode: string;
  totalQuestions: number;
  correctCount: number;
  wrongCount: number;
  completedAt: string;
  items?: SessionItemDetail[];
}

interface LatestAttemptPreview {
  questionId: string;
  chapterId: string;
  chapterTitle: string;
  subjectName: string;
  questionEn: string;
  optionsEn: string[];
  correctIndex: number;
  selectedIndex: number;
  isCorrect: boolean;
  updatedAt: string;
}

interface DetailedUserProfileResponse {
  profile: AdminUserRow & { totalWrongRetry: number };
  subjectBreakdown: SubjectBreakdownItem[];
  chapterBreakdown: ChapterBreakdownItem[];
  recentSessions: RecentSessionSummary[];
  latestAttempts?: LatestAttemptPreview[];
}

interface BatchItem {
  id: string;
  batch_number: number;
  total_generated: number;
  duplicates_removed: number;
  status: "draft" | "checked" | "published";
}

interface AdminQuestion {
  id: string;
  question_en: string;
  question_hi: string;
  options_en: string[];
  options_hi: string[];
  correct_index: number;
  explanation_en: string;
  explanation_hi: string;
  status: "draft" | "verified" | "published";
}

interface AdminPaperRow {
  id: string;
  subject_id: string;
  year: number;
  shift: string;
  title: string;
  is_available: boolean;
  uploaded_at: string | null;
  subject_name_en: string;
}

function formatDuration(totalSeconds: number, fallbackMinutes = 0): string {
  const secs = Math.max(totalSeconds || 0, (fallbackMinutes || 0) * 60);
  if (secs <= 0) return "0m";
  if (secs < 60) return `${secs}s`;
  const hrs = Math.floor(secs / 3600);
  const mins = Math.floor((secs % 3600) / 60);
  const remSecs = secs % 60;
  if (hrs > 0) return `${hrs}h ${mins}m`;
  return remSecs > 0 && mins < 5 ? `${mins}m ${remSecs}s` : `${mins}m`;
}

function formatIst(iso: string): string {
  try {
    return new Date(iso).toLocaleString("en-IN", {
      timeZone: "Asia/Kolkata",
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    });
  } catch {
    return iso;
  }
}

export function AdminView({
  lang,
  subjects,
  chapters,
  onDataChanged,
}: {
  lang: Lang;
  subjects: SubjectItem[];
  chapters: ChapterItem[];
  onDataChanged: () => void;
}) {
  const [tab, setTab] = useState<"users" | "mcq" | "pdf">("users");
  const [selectedSubject, setSelectedSubject] = useState("math");
  const [selectedChapter, setSelectedChapter] = useState("math-core-ch-1");

  const [statusMsg, setStatusMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // Users & Push Notification analytics
  const [userStats, setUserStats] = useState<{
    totalUsers: number;
    studentCount: number;
    activeSubscribers: number;
    totalUsageSeconds: number;
    totalUsageMinutes: number;
    totalAppOpens: number;
    totalQuestionsSolved: number;
    firebaseLiveSyncEnabled?: boolean;
    users: AdminUserRow[];
  } | null>(null);
  const [usersLoading, setUsersLoading] = useState(true);
  const [usersError, setUsersError] = useState<string | null>(null);
  const [userSearch, setUserSearch] = useState("");
  const [notifyTarget, setNotifyTarget] = useState("all");
  const [notifyTitle, setNotifyTitle] = useState("Jauhar Exam Prep • Study Reminder");
  const [notifyBody, setNotifyBody] = useState("");

  // Clicked User Profile Drill-Down state
  const [selectedProfile, setSelectedProfile] = useState<DetailedUserProfileResponse | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [chapterFilterMode, setChapterFilterMode] = useState<"remaining" | "solved">("remaining");
  const [expandedSessionId, setExpandedSessionId] = useState<string | null>(null);

  // MCQ Manager state
  const [counts, setCounts] = useState<{
    total: number;
    draft_count: number;
    verified_count: number;
    published_count: number;
  } | null>(null);
  const [batches, setBatches] = useState<BatchItem[]>([]);
  const [questions, setQuestions] = useState<AdminQuestion[]>([]);
  const [questionsLoading, setQuestionsLoading] = useState(false);
  const [questionsError, setQuestionsError] = useState<string | null>(null);
  const [aiBatchEnabled, setAiBatchEnabled] = useState(false);

  // Add 1 Question form
  const [qEn, setQEn] = useState("");
  const [qHi, setQHi] = useState("");
  const [optA, setOptA] = useState("");
  const [optB, setOptB] = useState("");
  const [optC, setOptC] = useState("");
  const [optD, setOptD] = useState("");
  const [correctIdx, setCorrectIdx] = useState(0);
  const [expEn, setExpEn] = useState("");

  // Inline Edit Question state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editQEn, setEditQEn] = useState("");
  const [editQHi, setEditQHi] = useState("");
  const [editOpts, setEditOpts] = useState<[string, string, string, string]>(["", "", "", ""]);
  const [editCorrectIdx, setEditCorrectIdx] = useState(0);
  const [editExpEn, setEditExpEn] = useState("");

  // Import JSON batch
  const [importJson, setImportJson] = useState("");

  // PDF Upload + Library state
  const [pdfSubject, setPdfSubject] = useState("math");
  const [pdfYear, setPdfYear] = useState("2026");
  const [pdfShift, setPdfShift] = useState("Annual");
  const [pdfTitle, setPdfTitle] = useState("");
  const [pdfFile, setPdfFile] = useState<File | null>(null);
  const [pdfList, setPdfList] = useState<AdminPaperRow[]>([]);
  const [pdfLoading, setPdfLoading] = useState(false);

  const subjectChapters = chapters.filter((c) => c.subject_id === selectedSubject);

  useEffect(() => {
    if (subjectChapters.length > 0 && !subjectChapters.some((c) => c.id === selectedChapter)) {
      setSelectedChapter(subjectChapters[0].id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedSubject]);

  async function loadUsersAnalytics(forceFresh = false) {
    if (!forceFresh && typeof window !== "undefined") {
      try {
        const cached = window.sessionStorage.getItem("jauhar_admin_users_v1");
        if (cached) {
          setUserStats(JSON.parse(cached));
          setUsersLoading(false);
        } else {
          setUsersLoading(true);
        }
      } catch {
        setUsersLoading(true);
      }
    } else if (!userStats) {
      setUsersLoading(true);
    }
    setUsersError(null);
    try {
      const res = await fetch(forceFresh ? "/api/admin/users?fresh=1" : "/api/admin/users");
      const data = await res.json();
      if (!res.ok) {
        setUsersError(data.error || "Could not load users.");
        return;
      }
      setUserStats(data);
      if (typeof window !== "undefined") {
        try {
          window.sessionStorage.setItem("jauhar_admin_users_v1", JSON.stringify(data));
        } catch {
          // ignore quota
        }
      }
    } catch {
      setUsersError("Network error loading user analytics.");
    } finally {
      setUsersLoading(false);
    }
  }

  async function openUserProfile(userId: string) {
    setProfileLoading(true);
    setProfileError(null);
    setSelectedProfile(null);
    setExpandedSessionId(null);
    try {
      const res = await fetch(`/api/admin/users/${encodeURIComponent(userId)}`);
      const data = await res.json();
      if (!res.ok) {
        setProfileError(data.error || "Could not load user profile details.");
        return;
      }
      setSelectedProfile(data);
      if (Array.isArray(data.recentSessions) && data.recentSessions.length > 0) {
        setExpandedSessionId(data.recentSessions[0].id);
      }
      setNotifyTarget(userId);
    } catch {
      setProfileError("Network error loading user profile.");
    } finally {
      setProfileLoading(false);
    }
  }

  async function loadAdminQuestions() {
    setQuestionsLoading(true);
    setQuestionsError(null);
    try {
      const res = await fetch(`/api/admin/questions?chapterId=${encodeURIComponent(selectedChapter)}`);
      const data = await res.json();
      if (!res.ok) {
        setQuestionsError(data.error || "Could not load chapter MCQs.");
        return;
      }
      setCounts(data.counts);
      setBatches(data.batches || []);
      setQuestions(data.questions || []);
      setAiBatchEnabled(Boolean(data.aiBatchGeneratorEnabled));
    } catch {
      setQuestionsError("Network error loading MCQs.");
    } finally {
      setQuestionsLoading(false);
    }
  }

  async function loadAdminPapers() {
    setPdfLoading(true);
    try {
      const res = await fetch(
        `/api/papers?subjectId=${encodeURIComponent(pdfSubject)}&year=${encodeURIComponent(pdfYear)}`
      );
      if (res.ok) {
        const data = await res.json();
        setPdfList((data.papers || []).filter((p: AdminPaperRow) => p.is_available));
      }
    } catch {
      // keep existing
    } finally {
      setPdfLoading(false);
    }
  }

  useEffect(() => {
    if (tab === "users") loadUsersAnalytics();
    if (tab === "mcq") loadAdminQuestions();
    if (tab === "pdf") loadAdminPapers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  useEffect(() => {
    if (tab === "mcq") loadAdminQuestions();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedChapter]);

  useEffect(() => {
    if (tab === "pdf") loadAdminPapers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pdfSubject, pdfYear]);

  async function handleSendNotification(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/admin/notify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetUserId: notifyTarget,
          title: notifyTitle,
          message: notifyBody,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStatusMsg({ type: "err", text: data.error || "Failed to send notification." });
      } else if (data.targetedUsers === 0 || (data.sent === 0 && data.failed === 0)) {
        setStatusMsg({
          type: "err",
          text: "0 active push subscriptions found for the selected user(s). Students must tap 'Enable Reminders' in Calendar & Reminders first.",
        });
      } else {
        setStatusMsg({
          type: "ok",
          text:
            `Push sent to ${data.sent} device(s) across ${data.targetedUsers} targeted user(s)` +
            (data.failed ? ` (${data.failed} failed)` : "") +
            ".",
        });
        setNotifyBody("");
      }
    } catch {
      setStatusMsg({ type: "err", text: "Network error sending push notification." });
    } finally {
      setBusy(false);
    }
  }

  async function handleAddSingle(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/admin/questions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chapterId: selectedChapter,
          action: "add_one",
          question: {
            question_en: qEn,
            question_hi: qHi || qEn,
            options_en: [optA, optB, optC, optD],
            options_hi: [optA, optB, optC, optD],
            correct_index: correctIdx,
            explanation_en: expEn,
            explanation_hi: expEn,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStatusMsg({ type: "err", text: data.error || "Failed to add question." });
      } else {
        setStatusMsg({
          type: "ok",
          text: `Added ${data.inserted} draft question (duplicates removed: ${data.duplicatesRemoved}). Verify & publish below!`,
        });
        setQEn("");
        setQHi("");
        setOptA("");
        setOptB("");
        setOptC("");
        setOptD("");
        setExpEn("");
        await loadAdminQuestions();
        onDataChanged();
      }
    } catch {
      setStatusMsg({ type: "err", text: "Network error adding question." });
    } finally {
      setBusy(false);
    }
  }

  function startEditQuestion(q: AdminQuestion) {
    setEditingId(q.id);
    setEditQEn(q.question_en);
    setEditQHi(q.question_hi || "");
    setEditOpts([
      q.options_en[0] || "",
      q.options_en[1] || "",
      q.options_en[2] || "",
      q.options_en[3] || "",
    ]);
    setEditCorrectIdx(q.correct_index);
    setEditExpEn(q.explanation_en || "");
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingId) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/admin/questions", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          questionId: editingId,
          action: "edit_question",
          question: {
            question_en: editQEn,
            question_hi: editQHi || editQEn,
            options_en: editOpts,
            options_hi: editOpts,
            correct_index: editCorrectIdx,
            explanation_en: editExpEn,
            explanation_hi: editExpEn,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStatusMsg({ type: "err", text: data.error || "Failed to update question." });
      } else {
        setStatusMsg({ type: "ok", text: "Question updated and verified!" });
        setEditingId(null);
        await loadAdminQuestions();
        onDataChanged();
      }
    } catch {
      setStatusMsg({ type: "err", text: "Network error saving edited question." });
    } finally {
      setBusy(false);
    }
  }

  async function handleImportBatch() {
    setBusy(true);
    setStatusMsg(null);
    try {
      const parsed = JSON.parse(importJson);
      const res = await fetch("/api/admin/questions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chapterId: selectedChapter,
          action: "import_batch",
          questions: parsed,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStatusMsg({ type: "err", text: data.error || "Import failed." });
      } else {
        setStatusMsg({
          type: "ok",
          text: `Imported ${data.inserted} questions into ${data.batchesCreated} batch(es) of 20. Duplicates removed: ${data.duplicatesRemoved}. Check answers before publishing.`,
        });
        setImportJson("");
        await loadAdminQuestions();
        onDataChanged();
      }
    } catch {
      setStatusMsg({ type: "err", text: "Invalid JSON format or network error. Provide an array of 4-option MCQ objects." });
    } finally {
      setBusy(false);
    }
  }

  async function handleGenerateAiBatch20() {
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/admin/questions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chapterId: selectedChapter,
          action: "generate_batch_ai",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStatusMsg({ type: "err", text: data.error || "AI batch generation failed." });
      } else {
        setStatusMsg({
          type: "ok",
          text: `Generated ${data.inserted} unique draft questions (duplicates removed: ${data.duplicatesRemoved}). Check answers before publishing!`,
        });
        await loadAdminQuestions();
        onDataChanged();
      }
    } catch {
      setStatusMsg({ type: "err", text: "Network error generating AI batch." });
    } finally {
      setBusy(false);
    }
  }

  async function batchAction(batchId: string, action: "verify_batch" | "publish_batch") {
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/admin/questions", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ batchId, action }),
      });
      const data = await res.json();
      if (!res.ok) {
        setStatusMsg({ type: "err", text: data.error || "Batch update failed." });
      } else {
        setStatusMsg({
          type: "ok",
          text:
            action === "verify_batch"
              ? "Batch marked as checked/verified. Ready to publish!"
              : "Batch published to students!",
        });
        await loadAdminQuestions();
        onDataChanged();
      }
    } catch {
      setStatusMsg({ type: "err", text: "Network error updating batch." });
    } finally {
      setBusy(false);
    }
  }

  async function questionAction(
    questionId: string,
    action: "verify_question" | "publish_question" | "delete"
  ) {
    setBusy(true);
    setStatusMsg(null);
    try {
      if (action === "delete") {
        const res = await fetch(`/api/admin/questions?questionId=${encodeURIComponent(questionId)}`, {
          method: "DELETE",
        });
        if (!res.ok) {
          const d = await res.json().catch(() => ({}));
          setStatusMsg({ type: "err", text: d.error || "Delete failed." });
          return;
        }
        setStatusMsg({ type: "ok", text: "Question deleted." });
      } else {
        const res = await fetch("/api/admin/questions", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ questionId, action }),
        });
        const data = await res.json();
        if (!res.ok) {
          setStatusMsg({ type: "err", text: data.error || "Action failed." });
          return;
        }
        setStatusMsg({
          type: "ok",
          text: action === "verify_question" ? "Question verified!" : "Question published!",
        });
      }
      await loadAdminQuestions();
      onDataChanged();
    } catch {
      setStatusMsg({ type: "err", text: "Network error updating question." });
    } finally {
      setBusy(false);
    }
  }

  async function handlePdfUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!pdfFile) {
      setStatusMsg({ type: "err", text: "Please choose a PDF file." });
      return;
    }
    setBusy(true);
    setStatusMsg(null);
    try {
      const fd = new FormData();
      fd.append("file", pdfFile);
      fd.append("subjectId", pdfSubject);
      fd.append("year", pdfYear);
      fd.append("shift", pdfShift);
      fd.append("title", pdfTitle);
      fd.append("isOfficial", "true");

      const res = await fetch("/api/papers", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) {
        setStatusMsg({ type: "err", text: data.error || "Upload failed." });
      } else {
        setStatusMsg({
          type: "ok",
          text: `PDF uploaded and saved (${pdfSubject} ${pdfYear} • ${pdfShift}).`,
        });
        setPdfFile(null);
        setPdfTitle("");
        await loadAdminPapers();
      }
    } catch {
      setStatusMsg({ type: "err", text: "Network error uploading PDF." });
    } finally {
      setBusy(false);
    }
  }

  async function handleDeletePaper(paperId: string) {
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await fetch(`/api/papers?paperId=${encodeURIComponent(paperId)}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) {
        setStatusMsg({ type: "err", text: data.error || "Failed to delete PDF." });
      } else {
        setStatusMsg({ type: "ok", text: "PDF removed from library." });
        await loadAdminPapers();
      }
    } catch {
      setStatusMsg({ type: "err", text: "Network error deleting PDF." });
    } finally {
      setBusy(false);
    }
  }

  const filteredUsers = (userStats?.users || []).filter((u) => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      u.name.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      (u.firebaseUid || "").toLowerCase().includes(q)
    );
  });

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }} className="animate-enter">
      <div className="glass-card" style={{ padding: 14 }}>
        <h1 style={{ margin: "0 0 8px", fontSize: 19, fontWeight: 800 }}>
          {lang === "hi" ? "एडमिन डैशबोर्ड (उपयोगकर्ता, MCQ व PDF)" : "Admin Dashboard (Users, MCQs & PDFs)"}
        </h1>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 6 }}>
          <button
            type="button"
            onClick={() => {
              setTab("users");
              setStatusMsg(null);
            }}
            className={tab === "users" ? "btn-primary" : "btn-secondary"}
            style={{ minHeight: 42, fontSize: 12, padding: "6px 8px" }}
          >
            Users &amp; Push
          </button>
          <button
            type="button"
            onClick={() => {
              setTab("mcq");
              setStatusMsg(null);
            }}
            className={tab === "mcq" ? "btn-primary" : "btn-secondary"}
            style={{ minHeight: 42, fontSize: 12, padding: "6px 8px" }}
          >
            MCQs
          </button>
          <button
            type="button"
            onClick={() => {
              setTab("pdf");
              setStatusMsg(null);
            }}
            className={tab === "pdf" ? "btn-primary" : "btn-secondary"}
            style={{ minHeight: 42, fontSize: 12, padding: "6px 8px" }}
          >
            PYQ PDFs
          </button>
        </div>
      </div>

      {statusMsg ? (
        <div
          role="status"
          className="glass-card"
          style={{
            padding: "10px 12px",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 8,
            borderColor: statusMsg.type === "err" ? "rgba(251, 113, 133, 0.5)" : "rgba(190, 242, 100, 0.45)",
            background: statusMsg.type === "err" ? "var(--accent-rose-soft)" : "rgba(16, 185, 129, 0.14)",
            color: statusMsg.type === "err" ? "#fecdd3" : "#ecfccb",
            fontSize: 13,
          }}
        >
          <span>{statusMsg.text}</span>
          <button
            type="button"
            onClick={() => setStatusMsg(null)}
            aria-label="Dismiss message"
            style={{
              background: "transparent",
              border: 0,
              color: "inherit",
              cursor: "pointer",
              padding: 4,
              display: "flex",
            }}
          >
            <X size={15} />
          </button>
        </div>
      ) : null}

      {tab === "users" ? (
        selectedProfile || profileLoading || profileError ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }} className="animate-enter">
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <button
                type="button"
                onClick={() => {
                  setSelectedProfile(null);
                  setProfileError(null);
                }}
                className="btn-secondary"
                style={{ minHeight: 38, padding: "6px 12px", fontSize: 12 }}
              >
                <ArrowLeft size={14} /> Back to All Users
              </button>
              {selectedProfile ? (
                <button
                  type="button"
                  onClick={() => openUserProfile(selectedProfile.profile.userId)}
                  className="btn-ghost"
                  style={{ minHeight: 36, fontSize: 12 }}
                >
                  Refresh Profile
                </button>
              ) : null}
            </div>

            {profileLoading ? (
              <div className="glass-card" style={{ padding: 24, textAlign: "center", fontSize: 13, color: "var(--text-secondary)" }}>
                Loading complete user profile...
              </div>
            ) : profileError ? (
              <div className="glass-card" style={{ padding: 16, color: "#fecdd3", fontSize: 13 }}>
                {profileError}
              </div>
            ) : selectedProfile ? (
              <>
                <div className="glass-card" style={{ padding: 14 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
                    <div>
                      <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>
                        {selectedProfile.profile.name}
                      </h2>
                      <div style={{ fontSize: 12, color: "var(--text-muted)", wordBreak: "break-all" }}>
                        {selectedProfile.profile.email} • {selectedProfile.profile.role} • 2nd Lang:{" "}
                        {selectedProfile.profile.secondLanguage || "sanskrit"}
                      </div>
                      {selectedProfile.profile.firebaseUid ? (
                        <div style={{ fontSize: 11, color: "#7dd3fc", marginTop: 2, wordBreak: "break-all" }}>
                          Firebase UID: <code>{selectedProfile.profile.firebaseUid}</code>
                        </div>
                      ) : null}
                      {selectedProfile.profile.lastTab || selectedProfile.profile.lastChapterId ? (
                        <div style={{ fontSize: 11, color: "#bef264", marginTop: 2 }}>
                          Last screen: <strong>{selectedProfile.profile.lastTab || "home"}</strong>
                          {selectedProfile.profile.lastChapterId
                            ? ` • Chapter: ${selectedProfile.profile.lastChapterId}`
                            : ""}
                        </div>
                      ) : null}
                      <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 4 }}>
                        Joined: {formatIst(selectedProfile.profile.createdAt)} IST • Last active:{" "}
                        {formatIst(selectedProfile.profile.lastSeenAt)} IST
                      </div>
                    </div>
                    <span
                      style={{
                        fontSize: 11,
                        padding: "4px 8px",
                        borderRadius: 999,
                        background:
                          selectedProfile.profile.pushDevices > 0
                            ? "rgba(190, 242, 100, 0.16)"
                            : "rgba(255,255,255,0.08)",
                        color: selectedProfile.profile.pushDevices > 0 ? "#bef264" : "var(--text-muted)",
                        fontWeight: 700,
                      }}
                    >
                      {selectedProfile.profile.pushDevices > 0
                        ? `Push: ${selectedProfile.profile.pushDevices}`
                        : "Push Off"}
                    </span>
                  </div>

                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginTop: 12 }}>
                    <div style={{ padding: 10, borderRadius: 12, background: "rgba(255,255,255,0.04)" }}>
                      <div style={{ fontSize: 11, color: "var(--text-muted)" }}>Total Time Open</div>
                      <div style={{ fontSize: 18, fontWeight: 800, color: "#6ee7b7" }}>
                        {formatDuration(
                          selectedProfile.profile.activeSeconds,
                          selectedProfile.profile.activeMinutes
                        )}
                      </div>
                    </div>
                    <div style={{ padding: 10, borderRadius: 12, background: "rgba(255,255,255,0.04)" }}>
                      <div style={{ fontSize: 11, color: "var(--text-muted)" }}>App Opened Count</div>
                      <div style={{ fontSize: 18, fontWeight: 800, color: "#fcd34d" }}>
                        {selectedProfile.profile.openCount} times
                      </div>
                    </div>
                    <div style={{ padding: 10, borderRadius: 12, background: "rgba(255,255,255,0.04)" }}>
                      <div style={{ fontSize: 11, color: "var(--text-muted)" }}>Questions Solved</div>
                      <div style={{ fontSize: 18, fontWeight: 800 }}>
                        {selectedProfile.profile.totalAnswered}{" "}
                        <span style={{ fontSize: 12, color: "#6ee7b7" }}>
                          ({selectedProfile.profile.accuracyPct}% acc)
                        </span>
                      </div>
                    </div>
                    <div style={{ padding: 10, borderRadius: 12, background: "rgba(255,255,255,0.04)" }}>
                      <div style={{ fontSize: 11, color: "var(--text-muted)" }}>Chapters Progress</div>
                      <div style={{ fontSize: 18, fontWeight: 800 }}>
                        {selectedProfile.profile.completedChapters}/{selectedProfile.profile.totalChapters}{" "}
                        <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
                          ({selectedProfile.profile.syllabusPct}%)
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* App Open Timestamps Log */}
                <div className="glass-card" style={{ padding: 14 }}>
                  <h3 style={{ margin: "0 0 8px", fontSize: 14, fontWeight: 700, display: "flex", alignItems: "center", gap: 6 }}>
                    <CalendarClock size={16} color="#ff5a1f" />
                    <span>
                      App Open Times ({selectedProfile.profile.openCount} total opens,{" "}
                      {selectedProfile.profile.openTimestamps.length} logged)
                    </span>
                  </h3>
                  {selectedProfile.profile.openTimestamps.length === 0 ? (
                    <p style={{ margin: 0, fontSize: 12, color: "var(--text-muted)" }}>
                      No app open timestamps recorded yet.
                    </p>
                  ) : (
                    <div style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: 180, overflowY: "auto" }}>
                      {selectedProfile.profile.openTimestamps.map((ts, idx) => (
                        <div
                          key={`${ts}-${idx}`}
                          style={{
                            padding: "6px 10px",
                            borderRadius: 8,
                            background: "rgba(15,23,42,0.75)",
                            border: "1px solid var(--border-subtle)",
                            fontSize: 12,
                            display: "flex",
                            justifyContent: "space-between",
                          }}
                        >
                          <span style={{ color: "var(--text-muted)" }}>
                            Open #{selectedProfile.profile.openCount - idx}
                          </span>
                          <strong>{formatIst(ts)} IST</strong>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Subjects Solved vs Remaining */}
                <div className="glass-card" style={{ padding: 14, display: "flex", flexDirection: "column", gap: 8 }}>
                  <h3 style={{ margin: 0, fontSize: 14, fontWeight: 700, display: "flex", alignItems: "center", gap: 6 }}>
                    <BookOpen size={16} color="#ff5a1f" />
                    <span>Subjects Solved &amp; Remaining</span>
                  </h3>
                  {selectedProfile.subjectBreakdown.map((sub) => (
                    <div
                      key={sub.subjectId}
                      style={{
                        padding: 10,
                        borderRadius: 10,
                        background: "rgba(15,23,42,0.75)",
                        border: "1px solid var(--border-subtle)",
                        fontSize: 12,
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                        <strong>
                          {sub.name_en} ({sub.name_hi})
                        </strong>
                        <span
                          style={{
                            fontSize: 10,
                            padding: "2px 7px",
                            borderRadius: 999,
                            fontWeight: 700,
                            background:
                              sub.status === "completed"
                                ? "rgba(16,185,129,0.2)"
                                : sub.status === "in_progress"
                                ? "rgba(245,158,11,0.2)"
                                : "rgba(255,255,255,0.08)",
                            color:
                              sub.status === "completed"
                                ? "#6ee7b7"
                                : sub.status === "in_progress"
                                ? "#fcd34d"
                                : "var(--text-muted)",
                          }}
                        >
                          {sub.status === "completed"
                            ? "Solved"
                            : sub.status === "in_progress"
                            ? "In Progress"
                            : "Remaining"}
                        </span>
                      </div>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginTop: 6, color: "var(--text-secondary)" }}>
                        <span>
                          Chapters: <strong>{sub.completedChapters}</strong>/{sub.totalChapters} ({sub.remainingChapters} left)
                        </span>
                        <span>
                          MCQs: <strong>{sub.answeredCount}</strong>/{sub.totalPublishedMcqs} solved ({sub.remainingMcqs} left)
                        </span>
                        <span>Acc: {sub.accuracyPct}%</span>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Chapters Remaining vs Solved */}
                <div className="glass-card" style={{ padding: 14, display: "flex", flexDirection: "column", gap: 8 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                    <h3 style={{ margin: 0, fontSize: 14, fontWeight: 700 }}>
                      Chapter Progress Breakdown
                    </h3>
                    <div style={{ display: "flex", gap: 4 }}>
                      <button
                        type="button"
                        onClick={() => setChapterFilterMode("remaining")}
                        className={chapterFilterMode === "remaining" ? "btn-primary" : "btn-secondary"}
                        style={{ minHeight: 30, padding: "4px 8px", fontSize: 11 }}
                      >
                        Remaining (
                        {selectedProfile.chapterBreakdown.filter((c) => !c.isCompleted).length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setChapterFilterMode("solved")}
                        className={chapterFilterMode === "solved" ? "btn-primary" : "btn-secondary"}
                        style={{ minHeight: 30, padding: "4px 8px", fontSize: 11 }}
                      >
                        Solved / Active (
                        {selectedProfile.chapterBreakdown.filter((c) => c.answeredCount > 0 || c.isCompleted).length})
                      </button>
                    </div>
                  </div>

                  <div style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: 260, overflowY: "auto" }}>
                    {selectedProfile.chapterBreakdown
                      .filter((c) =>
                        chapterFilterMode === "remaining"
                          ? !c.isCompleted
                          : c.answeredCount > 0 || c.isCompleted
                      )
                      .map((c) => (
                        <div
                          key={c.chapterId}
                          style={{
                            padding: 8,
                            borderRadius: 8,
                            background: "rgba(255,255,255,0.03)",
                            border: "1px solid var(--border-subtle)",
                            fontSize: 12,
                            display: "flex",
                            justifyContent: "space-between",
                            gap: 8,
                          }}
                        >
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontWeight: 700 }}>
                              {c.subjectName} Ch {c.chapterNumber}: {c.titleEn}
                            </div>
                            <div style={{ fontSize: 11, color: "var(--text-muted)" }}>
                              Solved: {c.answeredCount}/{c.publishedCount} MCQs • Correct: {c.correctCount} • Retry: {c.retryCount}
                            </div>
                          </div>
                          <span style={{ fontSize: 11, color: c.isCompleted ? "#6ee7b7" : "#fcd34d", flexShrink: 0 }}>
                            {c.isCompleted ? "Done" : c.answeredCount > 0 ? "Active" : "Remaining"}
                          </span>
                        </div>
                      ))}
                  </div>
                </div>

                {/* Last History Preview: Completed Sets + Individual Latest MCQ Answers */}
                <div className="glass-card" style={{ padding: 14, display: "flex", flexDirection: "column", gap: 10 }}>
                  <h3 style={{ margin: 0, fontSize: 15, fontWeight: 800, display: "flex", alignItems: "center", gap: 6 }}>
                    <History size={16} color="#ff5a1f" />
                    <span>Last History Preview ({selectedProfile.recentSessions.length} sets)</span>
                  </h3>

                  {selectedProfile.recentSessions.length === 0 ? (
                    <p style={{ margin: 0, fontSize: 12, color: "var(--text-muted)" }}>
                      No completed 10-MCQ sessions yet.
                    </p>
                  ) : (
                    selectedProfile.recentSessions.map((s, idx) => {
                      const isExpanded = expandedSessionId === s.id;
                      const pct = s.totalQuestions > 0 ? Math.round((s.correctCount / s.totalQuestions) * 100) : 0;
                      const items = s.items || [];
                      return (
                        <div
                          key={s.id}
                          style={{
                            padding: 10,
                            borderRadius: 10,
                            background: idx === 0 ? "rgba(255, 90, 31, 0.08)" : "rgba(15,23,42,0.75)",
                            border: idx === 0 ? "1px solid rgba(255, 90, 31, 0.45)" : "1px solid var(--border-subtle)",
                            fontSize: 12,
                          }}
                        >
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                            <div style={{ minWidth: 0 }}>
                              <div style={{ fontWeight: 700, color: "#f8fafc" }}>
                                {idx === 0 ? "Latest Set • " : ""}
                                <strong>{s.subjectName}</strong>: {s.chapterTitle}
                              </div>
                              <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 2 }}>
                                {s.correctCount}/{s.totalQuestions} ({pct}%) • {s.wrongCount} wrong •{" "}
                                {formatIst(s.completedAt)} IST
                              </div>
                            </div>
                            {items.length > 0 ? (
                              <button
                                type="button"
                                onClick={() => setExpandedSessionId(isExpanded ? null : s.id)}
                                className="btn-secondary"
                                style={{ minHeight: 32, padding: "4px 10px", fontSize: 11, flexShrink: 0 }}
                              >
                                {isExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                                <span>{isExpanded ? "Hide" : "Preview"}</span>
                              </button>
                            ) : null}
                          </div>

                          {isExpanded && items.length > 0 ? (
                            <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 10, maxHeight: 280, overflowY: "auto" }}>
                              {items.map((it, qIdx) => (
                                <div
                                  key={`${s.id}-${it.questionId}-${qIdx}`}
                                  style={{
                                    padding: 8,
                                    borderRadius: 8,
                                    background: "rgba(255,255,255,0.03)",
                                    border: it.is_correct
                                      ? "1px solid rgba(16, 185, 129, 0.3)"
                                      : "1px solid rgba(244, 63, 94, 0.35)",
                                    overflowWrap: "anywhere",
                                  }}
                                >
                                  <div style={{ fontWeight: 700, marginBottom: 3 }}>
                                    {qIdx + 1}. {it.question_en}
                                  </div>
                                  <div style={{ color: it.is_correct ? "#6ee7b7" : "#fda4af" }}>
                                    {it.is_correct ? "✓" : "✗"} User answered:{" "}
                                    {it.options_en?.[it.selected_index] ?? "—"}
                                  </div>
                                  {!it.is_correct ? (
                                    <div style={{ color: "#6ee7b7" }}>
                                      ✓ Correct: {it.options_en?.[it.correct_index] ?? "—"}
                                    </div>
                                  ) : null}
                                </div>
                              ))}
                            </div>
                          ) : null}
                        </div>
                      );
                    })
                  )}

                  {selectedProfile.latestAttempts && selectedProfile.latestAttempts.length > 0 ? (
                    <div style={{ marginTop: 4 }}>
                      <div style={{ fontSize: 12, fontWeight: 700, color: "var(--accent-lime)", marginBottom: 6 }}>
                        Most Recent Individual MCQ Answers ({selectedProfile.latestAttempts.length})
                      </div>
                      <div style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: 260, overflowY: "auto" }}>
                        {selectedProfile.latestAttempts.map((a, idx) => (
                          <div
                            key={`${a.questionId}-${idx}`}
                            style={{
                              padding: 8,
                              borderRadius: 8,
                              background: "rgba(15,23,42,0.75)",
                              border: a.isCorrect
                                ? "1px solid rgba(16, 185, 129, 0.25)"
                                : "1px solid rgba(244, 63, 94, 0.3)",
                              fontSize: 11,
                              overflowWrap: "anywhere",
                            }}
                          >
                            <div style={{ display: "flex", justifyContent: "space-between", gap: 6, color: "var(--text-muted)", marginBottom: 3 }}>
                              <span>{a.subjectName} • {a.chapterTitle}</span>
                              <span style={{ flexShrink: 0 }}>{formatIst(a.updatedAt)} IST</span>
                            </div>
                            <div style={{ fontWeight: 700, color: "#f8fafc", marginBottom: 2 }}>
                              {a.questionEn}
                            </div>
                            <div style={{ color: a.isCorrect ? "#6ee7b7" : "#fda4af" }}>
                              {a.isCorrect ? "✓ Correct:" : "✗ Wrong:"} {a.optionsEn[a.selectedIndex] ?? "—"}
                              {!a.isCorrect ? ` (Ans: ${a.optionsEn[a.correctIndex] ?? "—"})` : ""}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </div>

                {/* Direct Push to this User */}
                <form onSubmit={handleSendNotification} className="glass-card" style={{ padding: 14, display: "flex", flexDirection: "column", gap: 10 }}>
                  <h3 style={{ margin: 0, fontSize: 14, fontWeight: 700, display: "flex", alignItems: "center", gap: 6 }}>
                    <Bell size={15} color="#ff5a1f" />
                    <span>Send Push Notification to {selectedProfile.profile.name}</span>
                  </h3>
                  <input
                    className="field-input"
                    required
                    value={notifyTitle}
                    onChange={(e) => setNotifyTitle(e.target.value)}
                    placeholder="Title"
                  />
                  <textarea
                    className="field-textarea"
                    rows={2}
                    required
                    value={notifyBody}
                    onChange={(e) => setNotifyBody(e.target.value)}
                    placeholder={`Message for ${selectedProfile.profile.name}...`}
                  />
                  <button type="submit" disabled={busy} className="btn-primary">
                    <Send size={15} /> {busy ? "Sending..." : "Send Direct Push"}
                  </button>
                </form>
              </>
            ) : null}
          </div>
        ) : (
          <>
            {/* Global Usage Summary Cards */}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 }}>
              <div className="glass-card" style={{ padding: 10 }}>
                <div style={{ fontSize: 10, color: "var(--text-muted)" }}>Total Users</div>
                <div style={{ fontSize: 20, fontWeight: 800, marginTop: 2 }}>
                  {userStats?.totalUsers ?? "—"}
                </div>
              </div>
              <div className="glass-card" style={{ padding: 10 }}>
                <div style={{ fontSize: 10, color: "var(--text-muted)" }}>Total App Usage</div>
                <div style={{ fontSize: 20, fontWeight: 800, marginTop: 2, color: "#6ee7b7" }}>
                  {userStats ? formatDuration(userStats.totalUsageSeconds, userStats.totalUsageMinutes) : "—"}
                </div>
              </div>
              <div className="glass-card" style={{ padding: 10 }}>
                <div style={{ fontSize: 10, color: "var(--text-muted)" }}>Total App Opens</div>
                <div style={{ fontSize: 20, fontWeight: 800, marginTop: 2, color: "#fcd34d" }}>
                  {userStats?.totalAppOpens ?? "—"}
                </div>
              </div>
              <div className="glass-card" style={{ padding: 10 }}>
                <div style={{ fontSize: 10, color: "var(--text-muted)" }}>Students</div>
                <div style={{ fontSize: 18, fontWeight: 800, marginTop: 2 }}>
                  {userStats?.studentCount ?? "—"}
                </div>
              </div>
              <div className="glass-card" style={{ padding: 10 }}>
                <div style={{ fontSize: 10, color: "var(--text-muted)" }}>MCQs Solved</div>
                <div style={{ fontSize: 18, fontWeight: 800, marginTop: 2, color: "#7dd3fc" }}>
                  {userStats?.totalQuestionsSolved ?? "—"}
                </div>
              </div>
              <div className="glass-card" style={{ padding: 10 }}>
                <div style={{ fontSize: 10, color: "var(--text-muted)" }}>Push Active</div>
                <div style={{ fontSize: 18, fontWeight: 800, marginTop: 2, color: "#bef264" }}>
                  {userStats?.activeSubscribers ?? "—"}
                </div>
              </div>
            </div>

            <form onSubmit={handleSendNotification} className="glass-card" style={{ padding: 14, display: "flex", flexDirection: "column", gap: 10 }}>
              <h2 style={{ margin: 0, fontSize: 15, fontWeight: 700, display: "flex", alignItems: "center", gap: 6 }}>
                <Bell size={16} color="#ff5a1f" />
                <span>Send Push Notification to Student(s)</span>
              </h2>
              <div className="field-group">
                <label htmlFor="notify-target" className="field-label">Recipient</label>
                <select
                  id="notify-target"
                  className="field-select"
                  value={notifyTarget}
                  onChange={(e) => setNotifyTarget(e.target.value)}
                >
                  <option value="all">
                    All subscribed users ({userStats?.activeSubscribers ?? 0} with push)
                  </option>
                  {(userStats?.users || []).map((u) => (
                    <option key={u.userId} value={u.userId}>
                      {u.name} ({u.email}) — {u.pushDevices} device(s)
                    </option>
                  ))}
                </select>
              </div>
              <div className="field-group">
                <label htmlFor="notify-title" className="field-label">Notification Title</label>
                <input
                  id="notify-title"
                  className="field-input"
                  required
                  value={notifyTitle}
                  onChange={(e) => setNotifyTitle(e.target.value)}
                />
              </div>
              <div className="field-group">
                <label htmlFor="notify-msg" className="field-label">Message</label>
                <textarea
                  id="notify-msg"
                  className="field-textarea"
                  rows={3}
                  required
                  placeholder="Write a reminder or announcement for students..."
                  value={notifyBody}
                  onChange={(e) => setNotifyBody(e.target.value)}
                />
              </div>
              <button type="submit" disabled={busy} className="btn-primary">
                <Send size={15} /> {busy ? "Sending..." : "Send Notification"}
              </button>
            </form>

            <div className="glass-card" style={{ padding: 14, display: "flex", flexDirection: "column", gap: 10 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <h2 style={{ margin: 0, fontSize: 15, fontWeight: 700, display: "flex", alignItems: "center", gap: 6 }}>
                  <Users size={16} color="#ff5a1f" />
                  <span>Users (Tap Profile for Full Details)</span>
                </h2>
                <button
                  type="button"
                  disabled={usersLoading}
                  onClick={() => loadUsersAnalytics(true)}
                  className="btn-secondary"
                  style={{ minHeight: 34, padding: "4px 10px", fontSize: 12 }}
                >
                  {usersLoading ? "Syncing..." : "Refresh Live"}
                </button>
              </div>

              <div style={{ position: "relative" }}>
                <Search size={14} style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", color: "var(--text-muted)" }} />
                <input
                  type="search"
                  className="field-input"
                  style={{ paddingLeft: 34, minHeight: 40, fontSize: 13 }}
                  placeholder="Search user by name, email, or Firebase UID..."
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                />
              </div>

              {usersError ? (
                <div style={{ padding: 10, borderRadius: 10, background: "var(--accent-rose-soft)", color: "#fecdd3", fontSize: 13 }}>
                  {usersError}{" "}
                  <button
                    type="button"
                    onClick={() => loadUsersAnalytics(true)}
                    style={{ background: "transparent", border: 0, color: "#fff", textDecoration: "underline", cursor: "pointer" }}
                  >
                    Retry
                  </button>
                </div>
              ) : usersLoading && !userStats ? (
                <p style={{ margin: 0, fontSize: 13, color: "var(--text-muted)" }}>Loading users...</p>
              ) : filteredUsers.length === 0 ? (
                <p style={{ margin: 0, fontSize: 13, color: "var(--text-muted)" }}>
                  {userSearch.trim() ? "No matching users found." : "No signed-in users yet."}
                </p>
              ) : (
                filteredUsers.map((u) => {
                  const timeStr = formatDuration(u.activeSeconds, u.activeMinutes);
                  const latestOpen = u.openTimestamps?.[0] || u.lastSeenAt;
                  return (
                    <div
                      key={u.userId}
                      style={{
                        padding: 12,
                        borderRadius: 12,
                        background: "rgba(255,255,255,0.03)",
                        border: "1px solid var(--border-subtle)",
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "flex-start" }}>
                        <button
                          type="button"
                          onClick={() => openUserProfile(u.userId)}
                          style={{
                            flex: 1,
                            minWidth: 0,
                            textAlign: "left",
                            background: "transparent",
                            border: 0,
                            padding: 0,
                            color: "inherit",
                            cursor: "pointer",
                          }}
                        >
                          <div style={{ fontSize: 14, fontWeight: 700, color: "#f8fafc", display: "flex", alignItems: "center", gap: 4 }}>
                            <span>{u.name}</span>
                            <span
                              style={{
                                fontSize: 10,
                                padding: "2px 6px",
                                borderRadius: 999,
                                background: u.role === "admin" ? "var(--accent-amber-soft)" : "rgba(255,255,255,0.08)",
                                color: u.role === "admin" ? "#fcd34d" : "#94a3b8",
                              }}
                            >
                              {u.role}
                            </span>
                            <ChevronRight size={14} color="#94a3b8" />
                          </div>
                          <div style={{ fontSize: 12, color: "var(--text-muted)", wordBreak: "break-all" }}>
                            {u.email}
                          </div>
                          {u.firebaseUid ? (
                            <div style={{ fontSize: 10, color: "#7dd3fc", wordBreak: "break-all", marginTop: 1 }}>
                              UID: {u.firebaseUid}
                            </div>
                          ) : null}
                        </button>
                        <button
                          type="button"
                          onClick={() => openUserProfile(u.userId)}
                          className="btn-secondary"
                          style={{ minHeight: 32, padding: "4px 10px", fontSize: 11, flexShrink: 0 }}
                        >
                          Profile
                        </button>
                      </div>

                      <div
                        style={{
                          display: "grid",
                          gridTemplateColumns: "1fr 1fr",
                          gap: 8,
                          marginTop: 10,
                          fontSize: 12,
                          color: "var(--text-secondary)",
                        }}
                      >
                        <div>
                          Work: <strong>{u.completedChapters}/{u.totalChapters}</strong> ch ({u.syllabusPct}%)
                        </div>
                        <div>
                          MCQs: <strong>{u.totalAnswered}</strong> solved ({u.accuracyPct}% acc)
                        </div>
                        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                          <Clock size={12} color="#10b981" />
                          <span>Usage: <strong>{timeStr}</strong> ({u.studyDaysCount}d)</span>
                        </div>
                        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                          <Activity size={12} color="#fcd34d" />
                          <span>Opened: <strong>{u.openCount}×</strong> • Push {u.pushDevices > 0 ? "on" : "off"}</span>
                        </div>
                      </div>

                      <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 6 }}>
                        Last opened: {formatIst(latestOpen)} IST
                        {u.lastTab || u.lastChapterId ? (
                          <div style={{ color: "#bef264", marginTop: 2 }}>
                            Last screen: {u.lastTab || "home"}
                            {u.lastChapterId ? ` • ${u.lastChapterId}` : ""}
                          </div>
                        ) : null}
                        {u.lastPracticedTitle ? (
                          <div style={{ color: "#7dd3fc", marginTop: 2 }}>
                            Last history: {u.lastPracticedSubject} • {u.lastPracticedTitle}
                          </div>
                        ) : null}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </>
        )
      ) : tab === "mcq" ? (
        <>
          <div className="glass-card" style={{ padding: 14, display: "flex", flexDirection: "column", gap: 10 }}>
            <div className="field-group">
              <label htmlFor="adm-subj" className="field-label">Subject</label>
              <select
                id="adm-subj"
                value={selectedSubject}
                onChange={(e) => setSelectedSubject(e.target.value)}
                className="field-select"
              >
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name_en} ({s.name_hi})
                  </option>
                ))}
              </select>
            </div>
            <div className="field-group">
              <label htmlFor="adm-chap" className="field-label">Chapter</label>
              <select
                id="adm-chap"
                value={selectedChapter}
                onChange={(e) => setSelectedChapter(e.target.value)}
                className="field-select"
              >
                {subjectChapters.map((c) => (
                  <option key={c.id} value={c.id}>
                    Ch {c.chapter_number}: {c.title_en} ({c.published_count}/200)
                  </option>
                ))}
              </select>
            </div>

            {questionsError ? (
              <div style={{ fontSize: 12, color: "#fecdd3" }}>{questionsError}</div>
            ) : counts ? (
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8, fontSize: 12 }}>
                <span style={{ padding: "4px 8px", borderRadius: 8, background: "rgba(16,185,129,0.16)", color: "#6ee7b7" }}>
                  Published: {counts.published_count}
                </span>
                <span style={{ padding: "4px 8px", borderRadius: 8, background: "rgba(56,189,248,0.16)", color: "#7dd3fc" }}>
                  Checked/Verified: {counts.verified_count}
                </span>
                <span style={{ padding: "4px 8px", borderRadius: 8, background: "rgba(245,158,11,0.16)", color: "#fcd34d" }}>
                  Draft: {counts.draft_count}
                </span>
              </div>
            ) : null}

            <button
              type="button"
              disabled={busy}
              onClick={handleGenerateAiBatch20}
              className="btn-secondary"
            >
              <Sparkles size={16} color="#f59e0b" />
              <span>
                {aiBatchEnabled
                  ? "Generate Draft Batch of 20 (Server AI)"
                  : "Generate Batch of 20 (Needs GEMINI_API_KEY)"}
              </span>
            </button>
          </div>

          {batches.length > 0 ? (
            <div className="glass-card" style={{ padding: 14 }}>
              <h2 style={{ margin: "0 0 10px", fontSize: 15 }}>Batches of 20 (Check → Publish)</h2>
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {batches.map((b) => (
                  <div
                    key={b.id}
                    style={{
                      padding: 10,
                      borderRadius: 10,
                      background: "rgba(15,23,42,0.78)",
                      border: "1px solid var(--border-subtle)",
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 8,
                    }}
                  >
                    <div style={{ fontSize: 12 }}>
                      <strong>Batch #{b.batch_number}</strong> • {b.total_generated} Qs
                      {b.duplicates_removed > 0 ? ` (${b.duplicates_removed} dupes skipped)` : ""}
                      <div style={{ color: "var(--text-muted)" }}>Status: {b.status}</div>
                    </div>
                    <div style={{ display: "flex", gap: 6 }}>
                      {b.status === "draft" ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => batchAction(b.id, "verify_batch")}
                          className="btn-secondary"
                          style={{ minHeight: 36, padding: "4px 10px", fontSize: 12 }}
                        >
                          <Check size={14} /> Check
                        </button>
                      ) : null}
                      {b.status === "checked" ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => batchAction(b.id, "publish_batch")}
                          className="btn-primary"
                          style={{ minHeight: 36, padding: "4px 10px", fontSize: 12 }}
                        >
                          <CheckCheck size={14} /> Publish
                        </button>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          <form
            onSubmit={handleAddSingle}
            className="glass-card"
            style={{ padding: 14, display: "flex", flexDirection: "column", gap: 10 }}
          >
            <h2 style={{ margin: 0, fontSize: 15 }}>Add Single MCQ (Saved as Draft)</h2>
            <input
              className="field-input"
              placeholder="Question (English)"
              required
              value={qEn}
              onChange={(e) => setQEn(e.target.value)}
            />
            <input
              className="field-input"
              placeholder="Question (Hindi - optional)"
              value={qHi}
              onChange={(e) => setQHi(e.target.value)}
            />
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <input className="field-input" placeholder="Option A" required value={optA} onChange={(e) => setOptA(e.target.value)} />
              <input className="field-input" placeholder="Option B" required value={optB} onChange={(e) => setOptB(e.target.value)} />
              <input className="field-input" placeholder="Option C" required value={optC} onChange={(e) => setOptC(e.target.value)} />
              <input className="field-input" placeholder="Option D" required value={optD} onChange={(e) => setOptD(e.target.value)} />
            </div>
            <select
              className="field-select"
              value={correctIdx}
              onChange={(e) => setCorrectIdx(Number(e.target.value))}
            >
              <option value={0}>Correct: Option A</option>
              <option value={1}>Correct: Option B</option>
              <option value={2}>Correct: Option C</option>
              <option value={3}>Correct: Option D</option>
            </select>
            <input
              className="field-input"
              placeholder="Short Explanation"
              required
              value={expEn}
              onChange={(e) => setExpEn(e.target.value)}
            />
            <button type="submit" disabled={busy} className="btn-primary">
              <Plus size={16} /> Add Draft Question
            </button>
          </form>

          <div className="glass-card" style={{ padding: 14, display: "flex", flexDirection: "column", gap: 10 }}>
            <h2 style={{ margin: 0, fontSize: 15 }}>Import MCQs (JSON Array → Auto 20-Batches)</h2>
            <textarea
              className="field-textarea"
              rows={4}
              placeholder='[{"question_en":"...","options_en":["A","B","C","D"],"correct_index":0,"explanation_en":"..."}]'
              value={importJson}
              onChange={(e) => setImportJson(e.target.value)}
            />
            <button type="button" disabled={busy || !importJson.trim()} onClick={handleImportBatch} className="btn-secondary">
              <Upload size={16} /> Import &amp; Deduplicate
            </button>
          </div>

          <div className="glass-card" style={{ padding: 14 }}>
            <h2 style={{ margin: "0 0 10px", fontSize: 15 }}>
              Questions in Chapter ({questionsLoading ? "Loading..." : `${questions.length} shown`})
            </h2>
            <div style={{ display: "flex", flexDirection: "column", gap: 8, maxHeight: 420, overflowY: "auto" }}>
              {questions.map((q) =>
                editingId === q.id ? (
                  <form
                    key={q.id}
                    onSubmit={handleSaveEdit}
                    style={{
                      padding: 12,
                      borderRadius: 10,
                      background: "rgba(255, 90, 31, 0.1)",
                      border: "1px solid var(--border-accent)",
                      display: "flex",
                      flexDirection: "column",
                      gap: 8,
                    }}
                  >
                    <input
                      className="field-input"
                      required
                      value={editQEn}
                      onChange={(e) => setEditQEn(e.target.value)}
                      placeholder="Question (English)"
                    />
                    <input
                      className="field-input"
                      value={editQHi}
                      onChange={(e) => setEditQHi(e.target.value)}
                      placeholder="Question (Hindi - optional)"
                    />
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 6 }}>
                      {editOpts.map((val, idx) => (
                        <input
                          key={idx}
                          className="field-input"
                          required
                          value={val}
                          onChange={(e) => {
                            const next: [string, string, string, string] = [...editOpts] as [string, string, string, string];
                            next[idx] = e.target.value;
                            setEditOpts(next);
                          }}
                        />
                      ))}
                    </div>
                    <select
                      className="field-select"
                      value={editCorrectIdx}
                      onChange={(e) => setEditCorrectIdx(Number(e.target.value))}
                    >
                      <option value={0}>Correct: Option A</option>
                      <option value={1}>Correct: Option B</option>
                      <option value={2}>Correct: Option C</option>
                      <option value={3}>Correct: Option D</option>
                    </select>
                    <input
                      className="field-input"
                      required
                      value={editExpEn}
                      onChange={(e) => setEditExpEn(e.target.value)}
                      placeholder="Explanation"
                    />
                    <div style={{ display: "flex", gap: 6 }}>
                      <button type="submit" disabled={busy} className="btn-primary" style={{ minHeight: 36, fontSize: 12 }}>
                        <Check size={14} /> Save Changes
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="btn-secondary"
                        style={{ minHeight: 36, fontSize: 12 }}
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                ) : (
                  <div
                    key={q.id}
                    style={{
                      padding: 10,
                      borderRadius: 10,
                      background: "rgba(15,23,42,0.8)",
                      border: "1px solid var(--border-subtle)",
                      fontSize: 12,
                    }}
                  >
                    <div style={{ fontWeight: 700, marginBottom: 4 }}>{q.question_en}</div>
                    <div style={{ color: "var(--text-muted)", marginBottom: 6 }}>
                      Ans: {q.options_en[q.correct_index]} • Status: <strong>{q.status}</strong>
                    </div>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => startEditQuestion(q)}
                        className="btn-secondary"
                        style={{ minHeight: 32, padding: "4px 8px", fontSize: 11 }}
                      >
                        <Pencil size={12} /> Edit
                      </button>
                      {q.status === "draft" ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => questionAction(q.id, "verify_question")}
                          className="btn-secondary"
                          style={{ minHeight: 32, padding: "4px 8px", fontSize: 11 }}
                        >
                          <Check size={13} /> Verify Answer
                        </button>
                      ) : null}
                      {q.status === "verified" ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => questionAction(q.id, "publish_question")}
                          className="btn-primary"
                          style={{ minHeight: 32, padding: "4px 8px", fontSize: 11 }}
                        >
                          Publish
                        </button>
                      ) : null}
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => questionAction(q.id, "delete")}
                        className="btn-ghost"
                        style={{ minHeight: 32, padding: "4px 8px", fontSize: 11, color: "#fda4af" }}
                        aria-label="Delete question"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                )
              )}
            </div>
          </div>
        </>
      ) : (
        <>
          <form
            onSubmit={handlePdfUpload}
            className="glass-card"
            style={{ padding: 14, display: "flex", flexDirection: "column", gap: 12 }}
          >
            <div style={{ display: "flex", gap: 8, alignItems: "flex-start", fontSize: 12, color: "#fde68a" }}>
              <ShieldAlert size={18} style={{ flexShrink: 0 }} />
              <span>
                Upload only official BSEB papers or files you have permission to use. Stored cleanly in app storage.
              </span>
            </div>

            <div className="field-group">
              <label htmlFor="pdf-subj" className="field-label">Subject</label>
              <select id="pdf-subj" className="field-select" value={pdfSubject} onChange={(e) => setPdfSubject(e.target.value)}>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>{s.name_en}</option>
                ))}
              </select>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <div className="field-group">
                <label htmlFor="pdf-yr" className="field-label">Year (2014–2026)</label>
                <select id="pdf-yr" className="field-select" value={pdfYear} onChange={(e) => setPdfYear(e.target.value)}>
                  {Array.from({ length: 13 }, (_, i) => 2026 - i).map((y) => (
                    <option key={y} value={String(y)}>{y}</option>
                  ))}
                </select>
              </div>
              <div className="field-group">
                <label htmlFor="pdf-sh" className="field-label">Shift</label>
                <select id="pdf-sh" className="field-select" value={pdfShift} onChange={(e) => setPdfShift(e.target.value)}>
                  <option value="Annual">Annual</option>
                  <option value="First Shift">First Shift</option>
                  <option value="Second Shift">Second Shift</option>
                </select>
              </div>
            </div>

            <div className="field-group">
              <label htmlFor="pdf-title" className="field-label">Title (optional)</label>
              <input
                id="pdf-title"
                className="field-input"
                placeholder="e.g. BSEB Class 10 Math 2026 Official Paper"
                value={pdfTitle}
                onChange={(e) => setPdfTitle(e.target.value)}
              />
            </div>

            <div className="field-group">
              <label htmlFor="pdf-file" className="field-label">PDF File (max 30 MB)</label>
              <input
                id="pdf-file"
                type="file"
                accept="application/pdf"
                required
                onChange={(e) => setPdfFile(e.target.files?.[0] || null)}
                className="field-input"
                style={{ padding: 10 }}
              />
            </div>

            <button type="submit" disabled={busy} className="btn-primary">
              <Upload size={16} /> {busy ? "Uploading..." : "Store PDF in Library"}
            </button>
          </form>

          <div className="glass-card" style={{ padding: 14, display: "flex", flexDirection: "column", gap: 8 }}>
            <h2 style={{ margin: 0, fontSize: 15, display: "flex", alignItems: "center", gap: 6 }}>
              <FileText size={16} color="#ff5a1f" />
              <span>Available PDFs ({pdfYear} • {subjects.find((s) => s.id === pdfSubject)?.name_en})</span>
            </h2>
            {pdfLoading ? (
              <p style={{ margin: 0, fontSize: 13, color: "var(--text-muted)" }}>Loading papers...</p>
            ) : pdfList.length === 0 ? (
              <p style={{ margin: 0, fontSize: 13, color: "var(--text-muted)" }}>No PDF stored for this subject/year filter yet.</p>
            ) : (
              pdfList.map((p) => (
                <div
                  key={p.id}
                  style={{
                    padding: 10,
                    borderRadius: 10,
                    background: "rgba(15,23,42,0.78)",
                    border: "1px solid var(--border-subtle)",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 8,
                    fontSize: 12,
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 700 }}>{p.title}</div>
                    <div style={{ color: "var(--text-muted)" }}>{p.shift}</div>
                  </div>
                  <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                    <a
                      href={`/api/papers/${encodeURIComponent(p.id)}/file`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn-secondary"
                      style={{ minHeight: 32, padding: "4px 8px", fontSize: 11, textDecoration: "none" }}
                    >
                      <ExternalLink size={12} /> View
                    </a>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleDeletePaper(p.id)}
                      className="btn-ghost"
                      style={{ minHeight: 32, padding: "4px 8px", fontSize: 11, color: "#fda4af" }}
                      aria-label="Delete PDF"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </>
      )}
    </div>
  );
}
