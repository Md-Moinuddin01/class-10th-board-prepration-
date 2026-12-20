"use client";

import { ArrowUpRight, BookOpen, CheckCircle2, Flame, Target, Trophy } from "lucide-react";
import { AuthUser } from "@/lib/auth";
import { Lang } from "@/lib/i18n";
import { WALLPAPER_FOCUS } from "@/lib/wallpapers";
import { ProgressRing } from "./ProgressRing";
import { ChapterItem, SubjectItem } from "./SubjectsView";

interface ProfileSummary {
  daysLeft: number;
  targetExamDate: string;
  totalChapters: number;
  completedChapters: number;
  syllabusPct: number;
  totalAnswered: number;
  totalCorrect: number;
  accuracyPct: number;
  studyStreak: number;
  todayQuestions: number;
}

export function ProfileAnalyticsView({
  user,
  lang,
  wallpaperChoice,
  summary,
  subjects,
  chapters,
  weakChapters,
  onOpenChapter,
}: {
  user: AuthUser;
  lang: Lang;
  wallpaperChoice: number;
  summary: ProfileSummary;
  subjects: SubjectItem[];
  chapters: ChapterItem[];
  weakChapters: Array<{
    id: string;
    subject_id: string;
    chapter_number: number;
    title_en: string;
    title_hi: string;
    answered_count: number;
    correct_count: number;
    retry_count: number;
  }>;
  onOpenChapter: (chapterId: string) => void;
}) {
  const visibleSubjects = subjects.filter(
    (s) => s.is_elective_pair === 0 || s.id === user.second_language
  );

  const totalPendingRetry = chapters.reduce((acc, c) => acc + (c.retry_count || 0), 0);
  const remainingChapters = Math.max(0, summary.totalChapters - summary.completedChapters);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }} className="animate-enter">
      {/* Identity Card */}
      <section className="glass-card" style={{ display: "flex", alignItems: "center", gap: 14 }}>
        <img
          src={`/wallpapers/jauhar-bg-${wallpaperChoice}.webp`}
          alt={user.name}
          style={{
            width: 58,
            height: 58,
            borderRadius: "50%",
            objectFit: "cover",
            objectPosition: WALLPAPER_FOCUS[wallpaperChoice]?.thumbPos || "50% 50%",
            border: "2px solid rgba(255, 90, 31, 0.8)",
            flexShrink: 0,
          }}
        />
        <div style={{ minWidth: 0, flex: 1 }}>
          <h1
            style={{
              margin: 0,
              fontSize: 19,
              fontWeight: 800,
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
            }}
          >
            {user.name}
          </h1>
          <div style={{ fontSize: 12, color: "var(--text-muted)", wordBreak: "break-all" }}>
            {user.email}
          </div>
          <div style={{ fontSize: 11, color: "#fcd34d", fontWeight: 700, marginTop: 4 }}>
            BSEB Class 10 • Matric 2027 • {user.second_language === "urdu" ? "Urdu" : "Sanskrit"}
          </div>
        </div>
      </section>

      {/* Overall Progress Rings */}
      <section className="hero-stats-card">
        <div style={{ fontSize: 13, fontWeight: 700, color: "var(--text-secondary)", marginBottom: 12 }}>
          {lang === "hi" ? "आपका प्रगति विश्लेषण" : "Your Progress Analytics"}
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, justifyItems: "center" }}>
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}>
            <ProgressRing
              value={summary.syllabusPct}
              size={96}
              color="#bef264"
              label={`${summary.syllabusPct}%`}
              sublabel={lang === "hi" ? "सिलेबस" : "Syllabus"}
            />
            <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>
              <strong>{summary.completedChapters}</strong>/{summary.totalChapters}{" "}
              {lang === "hi" ? "अध्याय पूर्ण" : "Chapters Done"}
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}>
            <ProgressRing
              value={summary.accuracyPct}
              size={96}
              color="#ff5a1f"
              label={`${summary.accuracyPct}%`}
              sublabel={lang === "hi" ? "सटीकता" : "Accuracy"}
            />
            <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>
              <strong>{summary.totalCorrect}</strong>/{summary.totalAnswered}{" "}
              {lang === "hi" ? "सही उत्तर" : "Correct MCQs"}
            </div>
          </div>
        </div>

        {/* 4 Compact Analytics Tiles */}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginTop: 14 }}>
          <div style={{ padding: 10, borderRadius: 14, background: "rgba(255,255,255,0.04)" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, color: "var(--text-muted)" }}>
              <Trophy size={13} color="#bef264" />
              <span>{lang === "hi" ? "कुल हल प्रश्न" : "MCQs Solved"}</span>
            </div>
            <div style={{ fontSize: 18, fontWeight: 800, marginTop: 2 }}>{summary.totalAnswered}</div>
          </div>

          <div style={{ padding: 10, borderRadius: 14, background: "rgba(255,255,255,0.04)" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, color: "var(--text-muted)" }}>
              <Flame size={13} color="#ff5a1f" />
              <span>{lang === "hi" ? "अध्ययन स्ट्रीक" : "Study Streak"}</span>
            </div>
            <div style={{ fontSize: 18, fontWeight: 800, marginTop: 2 }}>
              {summary.studyStreak} {lang === "hi" ? "दिन" : "days"}
            </div>
          </div>

          <div style={{ padding: 10, borderRadius: 14, background: "rgba(255,255,255,0.04)" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, color: "var(--text-muted)" }}>
              <BookOpen size={13} color="#7dd3fc" />
              <span>{lang === "hi" ? "शेष अध्याय" : "Remaining Chapters"}</span>
            </div>
            <div style={{ fontSize: 18, fontWeight: 800, marginTop: 2 }}>{remainingChapters}</div>
          </div>

          <div style={{ padding: 10, borderRadius: 14, background: "rgba(255,255,255,0.04)" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, color: "var(--text-muted)" }}>
              <Target size={13} color="#fda4af" />
              <span>{lang === "hi" ? "दोहराने योग्य गलत" : "Wrong Pending"}</span>
            </div>
            <div style={{ fontSize: 18, fontWeight: 800, marginTop: 2 }}>{totalPendingRetry}</div>
          </div>
        </div>
      </section>

      {/* Subject-wise Progress Analytics */}
      <section className="glass-card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <h2 style={{ margin: 0, fontSize: 15, fontWeight: 800 }}>
          {lang === "hi" ? "विषय-वार प्रगति" : "Subject-Wise Progress"}
        </h2>

        {visibleSubjects.map((sub) => {
          const subChs = chapters.filter((c) => c.subject_id === sub.id);
          const doneCh = subChs.filter((c) => c.is_completed === 1).length;
          const totalPub = subChs.reduce((a, c) => a + c.published_count, 0);
          const solved = subChs.reduce((a, c) => a + c.answered_count, 0);
          const correct = subChs.reduce((a, c) => a + c.correct_count, 0);
          const acc = solved > 0 ? Math.round((correct / solved) * 100) : 0;
          const pct = totalPub > 0 ? Math.min(100, Math.round((solved / totalPub) * 100)) : 0;

          return (
            <div
              key={sub.id}
              style={{
                padding: 12,
                borderRadius: 14,
                background: "rgba(255,255,255,0.03)",
                border: "1px solid var(--border-subtle)",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <strong style={{ fontSize: 14 }}>{lang === "hi" ? sub.name_hi : sub.name_en}</strong>
                <span style={{ fontSize: 11, color: "#bef264", fontWeight: 700 }}>
                  {doneCh}/{subChs.length} {lang === "hi" ? "अध्याय" : "ch"}
                </span>
              </div>

              <div
                style={{
                  height: 6,
                  borderRadius: 999,
                  background: "rgba(148,163,184,0.18)",
                  overflow: "hidden",
                  margin: "8px 0 6px",
                }}
              >
                <div
                  style={{
                    height: "100%",
                    width: `${pct}%`,
                    background: "linear-gradient(90deg, #ff5a1f, #bef264)",
                  }}
                />
              </div>

              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, color: "var(--text-muted)" }}>
                <span>
                  {solved}/{totalPub} {lang === "hi" ? "MCQ हल" : "MCQs solved"}
                </span>
                <span>
                  {lang === "hi" ? "सटीकता:" : "Accuracy:"} {acc}%
                </span>
              </div>
            </div>
          );
        })}
      </section>

      {/* Weak Chapters to Improve */}
      <section className="glass-card" style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <h2 style={{ margin: 0, fontSize: 15, fontWeight: 800 }}>
          {lang === "hi" ? "सुधार योग्य अध्याय" : "Focus & Weak Chapters"}
        </h2>
        {weakChapters.length === 0 ? (
          <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: "#6ee7b7" }}>
            <CheckCircle2 size={16} />
            <span>
              {lang === "hi"
                ? "अभी कोई कमजोर अध्याय नहीं — बहुत अच्छा!"
                : "No weak chapters right now — great going!"}
            </span>
          </div>
        ) : (
          weakChapters.map((w) => {
            const acc = w.answered_count > 0 ? Math.round((w.correct_count / w.answered_count) * 100) : 0;
            return (
              <button
                key={w.id}
                type="button"
                onClick={() => onOpenChapter(w.id)}
                style={{
                  padding: 10,
                  borderRadius: 12,
                  background: "rgba(251, 113, 133, 0.08)",
                  border: "1px solid rgba(251, 113, 133, 0.28)",
                  color: "inherit",
                  textAlign: "left",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 8,
                  cursor: "pointer",
                }}
              >
                <div>
                  <div style={{ fontSize: 13, fontWeight: 700 }}>
                    Ch {w.chapter_number}: {lang === "hi" ? w.title_hi : w.title_en}
                  </div>
                  <div style={{ fontSize: 11, color: "#fda4af" }}>
                    {acc}% acc • {w.retry_count} {lang === "hi" ? "गलत लंबित" : "wrong pending"}
                  </div>
                </div>
                <ArrowUpRight size={16} color="#fda4af" />
              </button>
            );
          })
        )}
      </section>
    </div>
  );
}
