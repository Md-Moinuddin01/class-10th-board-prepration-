"use client";

import { useEffect, useState } from "react";
import { Bell, Check, Clock, Plus, Send, Sparkles, Trash2, Upload, ShieldAlert, CheckCheck, Users } from "lucide-react";
import { Lang } from "@/lib/i18n";
import { ChapterItem, SubjectItem } from "./SubjectsView";

interface AdminUserRow {
  userId: string;
  name: string;
  email: string;
  role: "student" | "admin";
  createdAt: string;
  lastSeenAt: string;
  activeMinutes: number;
  loginCount: number;
  totalChapters: number;
  completedChapters: number;
  syllabusPct: number;
  totalAnswered: number;
  totalCorrect: number;
  accuracyPct: number;
  studyDaysCount: number;
  pushDevices: number;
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

  // Users & Push Notification analytics
  const [userStats, setUserStats] = useState<{
    totalUsers: number;
    studentCount: number;
    activeSubscribers: number;
    users: AdminUserRow[];
  } | null>(null);
  const [notifyTarget, setNotifyTarget] = useState("all");
  const [notifyTitle, setNotifyTitle] = useState("Jauhar Exam Prep • Study Reminder");
  const [notifyBody, setNotifyBody] = useState("");

  const [counts, setCounts] = useState<{
    total: number;
    draft_count: number;
    verified_count: number;
    published_count: number;
  } | null>(null);
  const [batches, setBatches] = useState<BatchItem[]>([]);
  const [questions, setQuestions] = useState<AdminQuestion[]>([]);
  const [aiBatchEnabled, setAiBatchEnabled] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Add 1 Question form
  const [qEn, setQEn] = useState("");
  const [qHi, setQHi] = useState("");
  const [optA, setOptA] = useState("");
  const [optB, setOptB] = useState("");
  const [optC, setOptC] = useState("");
  const [optD, setOptD] = useState("");
  const [correctIdx, setCorrectIdx] = useState(0);
  const [expEn, setExpEn] = useState("");

  // Import JSON batch
  const [importJson, setImportJson] = useState("");

  // PDF Upload state
  const [pdfSubject, setPdfSubject] = useState("math");
  const [pdfYear, setPdfYear] = useState("2026");
  const [pdfShift, setPdfShift] = useState("Annual");
  const [pdfTitle, setPdfTitle] = useState("");
  const [pdfFile, setPdfFile] = useState<File | null>(null);

  const subjectChapters = chapters.filter((c) => c.subject_id === selectedSubject);

  useEffect(() => {
    if (subjectChapters.length > 0 && !subjectChapters.some((c) => c.id === selectedChapter)) {
      setSelectedChapter(subjectChapters[0].id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedSubject]);

  async function loadAdminQuestions() {
    const res = await fetch(`/api/admin/questions?chapterId=${encodeURIComponent(selectedChapter)}`);
    if (!res.ok) return;
    const data = await res.json();
    setCounts(data.counts);
    setBatches(data.batches || []);
    setQuestions(data.questions || []);
    setAiBatchEnabled(Boolean(data.aiBatchGeneratorEnabled));
  }

  useEffect(() => {
    loadAdminQuestions();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedChapter]);

  async function loadUsersAnalytics() {
    const res = await fetch("/api/admin/users");
    if (!res.ok) return;
    setUserStats(await res.json());
  }

  useEffect(() => {
    if (tab === "users") {
      loadUsersAnalytics();
    }
  }, [tab]);

  async function handleSendNotification(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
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
        setMessage(data.error || "Failed to send notification.");
      } else {
        setMessage(
          `Push sent to ${data.sent} device(s) across ${data.targetedUsers} targeted user(s)` +
            (data.failed ? ` (${data.failed} failed)` : "") +
            "."
        );
        setNotifyBody("");
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleAddSingle(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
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
        setMessage(data.error || "Failed to add question");
      } else {
        setMessage(`Added ${data.inserted} draft question (duplicates removed: ${data.duplicatesRemoved}). Verify before publishing!`);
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
    } finally {
      setBusy(false);
    }
  }

  async function handleImportBatch() {
    setBusy(true);
    setMessage(null);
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
        setMessage(data.error || "Import failed");
      } else {
        setMessage(
          `Imported ${data.inserted} questions into ${data.batchesCreated} batch(es) of 20. Duplicates removed: ${data.duplicatesRemoved}. Status: Draft (check answers before publishing).`
        );
        setImportJson("");
        await loadAdminQuestions();
        onDataChanged();
      }
    } catch {
      setMessage("Invalid JSON format. Provide an array of MCQ objects.");
    } finally {
      setBusy(false);
    }
  }

  async function handleGenerateAiBatch20() {
    setBusy(true);
    setMessage(null);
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
        setMessage(data.error || "AI batch generation failed");
      } else {
        setMessage(
          `Generated ${data.inserted} unique draft questions (duplicates removed: ${data.duplicatesRemoved}). Check answers before publishing!`
        );
        await loadAdminQuestions();
      }
    } finally {
      setBusy(false);
    }
  }

  async function batchAction(batchId: string, action: "verify_batch" | "publish_batch") {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/admin/questions", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ batchId, action }),
      });
      const data = await res.json();
      if (!res.ok) setMessage(data.error);
      else {
        setMessage(
          action === "verify_batch"
            ? "Batch marked as checked/verified. Ready to publish!"
            : "Batch published to students!"
        );
        await loadAdminQuestions();
        onDataChanged();
      }
    } finally {
      setBusy(false);
    }
  }

  async function questionAction(
    questionId: string,
    action: "verify_question" | "publish_question" | "delete"
  ) {
    setBusy(true);
    try {
      if (action === "delete") {
        await fetch(`/api/admin/questions?questionId=${encodeURIComponent(questionId)}`, {
          method: "DELETE",
        });
      } else {
        const res = await fetch("/api/admin/questions", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ questionId, action }),
        });
        const data = await res.json();
        if (!res.ok) setMessage(data.error);
      }
      await loadAdminQuestions();
      onDataChanged();
    } finally {
      setBusy(false);
    }
  }

  async function handlePdfUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!pdfFile) {
      setMessage("Please choose a PDF file.");
      return;
    }
    setBusy(true);
    setMessage(null);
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
        setMessage(data.error || "Upload failed");
      } else {
        setMessage(`PDF uploaded and stored locally (${pdfSubject} ${pdfYear}).`);
        setPdfFile(null);
        setPdfTitle("");
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }} className="animate-enter">
      <div className="glass-card" style={{ padding: 14 }}>
        <h1 style={{ margin: "0 0 8px", fontSize: 19, fontWeight: 800 }}>
          {lang === "hi" ? "एडमिन पैनल (उपयोगकर्ता, MCQ व PDF)" : "Admin Panel (Users, MCQs & PDFs)"}
        </h1>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 6 }}>
          <button
            type="button"
            onClick={() => setTab("users")}
            className={tab === "users" ? "btn-primary" : "btn-secondary"}
            style={{ minHeight: 42, fontSize: 12, padding: "6px 8px" }}
          >
            Users &amp; Push
          </button>
          <button
            type="button"
            onClick={() => setTab("mcq")}
            className={tab === "mcq" ? "btn-primary" : "btn-secondary"}
            style={{ minHeight: 42, fontSize: 12, padding: "6px 8px" }}
          >
            MCQs
          </button>
          <button
            type="button"
            onClick={() => setTab("pdf")}
            className={tab === "pdf" ? "btn-primary" : "btn-secondary"}
            style={{ minHeight: 42, fontSize: 12, padding: "6px 8px" }}
          >
            PYQ PDFs
          </button>
        </div>
      </div>

      {message ? (
        <div
          role="status"
          className="glass-card"
          style={{
            padding: 12,
            borderColor: "var(--border-accent)",
            background: "rgba(245, 158, 11, 0.14)",
            fontSize: 13,
          }}
        >
          {message}
        </div>
      ) : null}

      {tab === "users" ? (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 }}>
            <div className="glass-card" style={{ padding: 12 }}>
              <div style={{ fontSize: 11, color: "var(--text-muted)" }}>Total Users</div>
              <div style={{ fontSize: 22, fontWeight: 800, marginTop: 2 }}>
                {userStats?.totalUsers ?? "—"}
              </div>
            </div>
            <div className="glass-card" style={{ padding: 12 }}>
              <div style={{ fontSize: 11, color: "var(--text-muted)" }}>Students</div>
              <div style={{ fontSize: 22, fontWeight: 800, marginTop: 2, color: "#10b981" }}>
                {userStats?.studentCount ?? "—"}
              </div>
            </div>
            <div className="glass-card" style={{ padding: 12 }}>
              <div style={{ fontSize: 11, color: "var(--text-muted)" }}>Push Active</div>
              <div style={{ fontSize: 22, fontWeight: 800, marginTop: 2, color: "#fcd34d" }}>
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
                className="field-input"
                rows={3}
                required
                placeholder="Write a reminder or announcement for students..."
                value={notifyBody}
                onChange={(e) => setNotifyBody(e.target.value)}
              />
            </div>
            <button type="submit" disabled={busy} className="btn-primary">
              <Send size={15} /> Send Notification
            </button>
          </form>

          <div className="glass-card" style={{ padding: 14, display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <h2 style={{ margin: 0, fontSize: 15, fontWeight: 700, display: "flex", alignItems: "center", gap: 6 }}>
                <Users size={16} color="#ff5a1f" />
                <span>Registered Users &amp; Study Progress</span>
              </h2>
              <button
                type="button"
                onClick={loadUsersAnalytics}
                className="btn-secondary"
                style={{ minHeight: 34, padding: "4px 10px", fontSize: 12 }}
              >
                Refresh
              </button>
            </div>

            {!userStats ? (
              <p style={{ margin: 0, fontSize: 13, color: "var(--text-muted)" }}>Loading users...</p>
            ) : userStats.users.length === 0 ? (
              <p style={{ margin: 0, fontSize: 13, color: "var(--text-muted)" }}>No signed-in users yet.</p>
            ) : (
              userStats.users.map((u) => {
                const hrs = Math.floor(u.activeMinutes / 60);
                const mins = u.activeMinutes % 60;
                const timeStr = hrs > 0 ? `${hrs}h ${mins}m` : `${mins}m`;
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
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 14, fontWeight: 700, color: "#f8fafc" }}>
                          {u.name}{" "}
                          <span
                            style={{
                              fontSize: 10,
                              padding: "2px 6px",
                              borderRadius: 999,
                              background: u.role === "admin" ? "var(--accent-amber-soft)" : "rgba(255,255,255,0.08)",
                              color: u.role === "admin" ? "#fcd34d" : "#94a3b8",
                              marginLeft: 4,
                            }}
                          >
                            {u.role}
                          </span>
                        </div>
                        <div style={{ fontSize: 12, color: "var(--text-muted)", wordBreak: "break-all" }}>
                          {u.email}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setNotifyTarget(u.userId)}
                        className="btn-ghost"
                        style={{ minHeight: 32, padding: "4px 8px", fontSize: 11, flexShrink: 0 }}
                      >
                        <Bell size={12} /> Select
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
                        <span>Time in app: <strong>{timeStr}</strong> ({u.studyDaysCount}d)</span>
                      </div>
                      <div>
                        Push devices: <strong>{u.pushDevices}</strong> • Logins: {u.loginCount}
                      </div>
                    </div>

                    <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 6 }}>
                      Last active: {new Date(u.lastSeenAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </>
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

            {counts ? (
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

          {/* Batch Check & Publish Workflow */}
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

          {/* Add Single Question */}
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

          {/* Bulk JSON Import in batches of 20 */}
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
              <Upload size={16} /> Import & Deduplicate
            </button>
          </div>

          {/* Question List (Draft/Verified/Published) */}
          <div className="glass-card" style={{ padding: 14 }}>
            <h2 style={{ margin: "0 0 10px", fontSize: 15 }}>
              Questions in Chapter ({questions.length} shown)
            </h2>
            <div style={{ display: "flex", flexDirection: "column", gap: 8, maxHeight: 360, overflowY: "auto" }}>
              {questions.map((q) => (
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
                  <div style={{ display: "flex", gap: 6 }}>
                    {q.status === "draft" ? (
                      <button
                        type="button"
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
                        onClick={() => questionAction(q.id, "publish_question")}
                        className="btn-primary"
                        style={{ minHeight: 32, padding: "4px 8px", fontSize: 11 }}
                      >
                        Publish
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => questionAction(q.id, "delete")}
                      className="btn-ghost"
                      style={{ minHeight: 32, padding: "4px 8px", fontSize: 11, color: "#fda4af" }}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </>
      ) : (
        <form
          onSubmit={handlePdfUpload}
          className="glass-card"
          style={{ padding: 14, display: "flex", flexDirection: "column", gap: 12 }}
        >
          <div style={{ display: "flex", gap: 8, alignItems: "flex-start", fontSize: 12, color: "#fde68a" }}>
            <ShieldAlert size={18} style={{ flexShrink: 0 }} />
            <span>
              Upload only official BSEB papers or files you have permission to use. Stored directly on this server.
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
            <Upload size={16} /> Store PDF in Library
          </button>
        </form>
      )}
    </div>
  );
}
