"use client";

import { useState } from "react";
import { BookOpen, CheckCircle2, ChevronRight, RotateCcw, ArrowLeft } from "lucide-react";
import { Lang } from "@/lib/i18n";

export interface SubjectItem {
  id: string;
  name_en: string;
  name_hi: string;
  book_en: string;
  book_hi: string;
  is_elective_pair: number;
}

export interface ChapterItem {
  id: string;
  subject_id: string;
  section_en: string;
  section_hi: string;
  chapter_number: number;
  title_en: string;
  title_hi: string;
  target_mcq_count: number;
  published_count: number;
  is_completed: number;
  answered_count: number;
  correct_count: number;
  retry_count: number;
}

export function SubjectsView({
  lang,
  subjects,
  chapters,
  secondLanguage,
  onSelectChapter,
  onChangeSecondLanguage,
}: {
  lang: Lang;
  subjects: SubjectItem[];
  chapters: ChapterItem[];
  secondLanguage: "sanskrit" | "urdu";
  onSelectChapter: (chapterId: string) => void;
  onChangeSecondLanguage: (next: "sanskrit" | "urdu") => void;
}) {
  const [selectedSubjectId, setSelectedSubjectId] = useState<string | null>(null);

  const selectedSubject = subjects.find((s) => s.id === selectedSubjectId) || null;

  if (selectedSubject) {
    const subjChapters = chapters.filter((c) => c.subject_id === selectedSubject.id);
    // Group by section
    const sections = new Map<string, { label: string; items: ChapterItem[] }>();
    for (const ch of subjChapters) {
      const secKey = ch.section_en || "Main";
      const secLabel = lang === "hi" ? ch.section_hi || secKey : secKey;
      if (!sections.has(secKey)) {
        sections.set(secKey, { label: secLabel, items: [] });
      }
      sections.get(secKey)!.items.push(ch);
    }

    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 12 }} className="animate-enter">
        <div className="glass-card" style={{ padding: 14 }}>
          <button
            type="button"
            onClick={() => setSelectedSubjectId(null)}
            className="btn-ghost"
            style={{ minHeight: 38, padding: "4px 10px", fontSize: 13, marginBottom: 8 }}
          >
            <ArrowLeft size={16} />
            {lang === "hi" ? "सभी विषय" : "All Subjects"}
          </button>
          <h1 style={{ margin: "0 0 4px", fontSize: 20, fontWeight: 800 }}>
            {lang === "hi" ? selectedSubject.name_hi : selectedSubject.name_en}
          </h1>
          <p style={{ margin: 0, fontSize: 12, color: "var(--text-secondary)" }}>
            {lang === "hi" ? selectedSubject.book_hi : selectedSubject.book_en} •{" "}
            {subjChapters.length} {lang === "hi" ? "अध्याय" : "Chapters"}
          </p>
        </div>

        {Array.from(sections.entries()).map(([secKey, group]) => (
          <section key={secKey} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <h2
              style={{
                margin: "4px 4px 2px",
                fontSize: 13,
                fontWeight: 700,
                color: "var(--accent-amber)",
                textTransform: "uppercase",
                letterSpacing: "0.04em",
              }}
            >
              {group.label}
            </h2>
            {group.items.map((ch) => {
              const title = lang === "hi" ? ch.title_hi : ch.title_en;
              const acc =
                ch.answered_count > 0 ? Math.round((ch.correct_count / ch.answered_count) * 100) : 0;

              return (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => onSelectChapter(ch.id)}
                  className="glass-card glass-card-interactive"
                  style={{
                    width: "100%",
                    textAlign: "left",
                    padding: 14,
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 12,
                    borderColor:
                      ch.published_count > 0 ? "rgba(16, 185, 129, 0.35)" : "var(--border-subtle)",
                  }}
                >
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 4 }}>
                      <span
                        style={{
                          fontSize: 11,
                          fontWeight: 700,
                          color: "#fde68a",
                          background: "var(--accent-amber-soft)",
                          padding: "2px 7px",
                          borderRadius: 6,
                        }}
                      >
                        Ch {ch.chapter_number}
                      </span>
                      {ch.is_completed === 1 ? (
                        <span
                          style={{
                            fontSize: 11,
                            color: "#6ee7b7",
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 3,
                          }}
                        >
                          <CheckCircle2 size={12} /> {lang === "hi" ? "पूर्ण" : "Done"}
                        </span>
                      ) : null}
                      {ch.retry_count > 0 ? (
                        <span
                          style={{
                            fontSize: 11,
                            color: "#fda4af",
                            display: "inline-flex",
                            alignItems: "center",
                            gap: 3,
                          }}
                        >
                          <RotateCcw size={11} /> {ch.retry_count}
                        </span>
                      ) : null}
                    </div>

                    <div style={{ fontSize: 15, fontWeight: 700, color: "var(--text-primary)" }}>
                      {title}
                    </div>

                    <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 4 }}>
                      {ch.published_count} / {ch.target_mcq_count} MCQs
                      {ch.answered_count > 0 ? ` • ${ch.answered_count} solved (${acc}%)` : ""}
                    </div>
                  </div>
                  <ChevronRight size={18} color="#94a3b8" style={{ flexShrink: 0 }} />
                </button>
              );
            })}
          </section>
        ))}
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }} className="animate-enter">
      <div className="glass-card" style={{ padding: 14 }}>
        <h1 style={{ margin: "0 0 4px", fontSize: 19, fontWeight: 800 }}>
          {lang === "hi" ? "BSEB कक्षा 10 विषय" : "BSEB Class 10 Subjects"}
        </h1>
        <p style={{ margin: "0 0 10px", fontSize: 12, color: "var(--text-secondary)" }}>
          {lang === "hi"
            ? "बिहार बोर्ड पाठ्यक्रम (BTBC/SCERT) के अनुसार अध्याय-वार MCQ अभ्यास"
            : "Chapter-wise MCQ practice aligned with official Bihar Board (BTBC/SCERT) textbooks."}
        </p>

        <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12 }}>
          <span style={{ color: "var(--text-muted)" }}>
            {lang === "hi" ? "द्वितीय भाषा:" : "2nd Language:"}
          </span>
          <button
            type="button"
            onClick={() => onChangeSecondLanguage("sanskrit")}
            className={secondLanguage === "sanskrit" ? "btn-primary" : "btn-secondary"}
            style={{ minHeight: 34, padding: "4px 10px", fontSize: 12 }}
          >
            {lang === "hi" ? "संस्कृत" : "Sanskrit"}
          </button>
          <button
            type="button"
            onClick={() => onChangeSecondLanguage("urdu")}
            className={secondLanguage === "urdu" ? "btn-primary" : "btn-secondary"}
            style={{ minHeight: 34, padding: "4px 10px", fontSize: 12 }}
          >
            {lang === "hi" ? "उर्दू" : "Urdu"}
          </button>
        </div>
      </div>

      {subjects.map((s) => {
        const subChapters = chapters.filter((c) => c.subject_id === s.id);
        const completed = subChapters.filter((c) => c.is_completed === 1).length;
        const publishedTotal = subChapters.reduce((acc, c) => acc + c.published_count, 0);
        const pct = subChapters.length > 0 ? Math.round((completed / subChapters.length) * 100) : 0;
        const isInactiveElective = s.is_elective_pair === 1 && s.id !== secondLanguage;

        return (
          <button
            key={s.id}
            type="button"
            onClick={() => setSelectedSubjectId(s.id)}
            className="glass-card glass-card-interactive"
            style={{
              width: "100%",
              textAlign: "left",
              padding: 15,
              cursor: "pointer",
              opacity: isInactiveElective ? 0.68 : 1,
              display: "flex",
              flexDirection: "column",
              gap: 8,
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <div
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: 12,
                    background: "var(--accent-amber-soft)",
                    color: "var(--accent-amber)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    flexShrink: 0,
                  }}
                >
                  <BookOpen size={20} />
                </div>
                <div>
                  <div style={{ fontSize: 16, fontWeight: 800, color: "var(--text-primary)" }}>
                    {lang === "hi" ? s.name_hi : s.name_en}
                    {isInactiveElective ? (
                      <span style={{ fontSize: 11, color: "var(--text-muted)", fontWeight: 500, marginLeft: 6 }}>
                        ({lang === "hi" ? "वैकल्पिक" : "Optional"})
                      </span>
                    ) : null}
                  </div>
                  <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                    {lang === "hi" ? s.book_hi : s.book_en}
                  </div>
                </div>
              </div>
              <ChevronRight size={18} color="#94a3b8" />
            </div>

            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: "var(--text-muted)" }}>
              <span>
                {completed}/{subChapters.length} {lang === "hi" ? "अध्याय पूर्ण" : "chapters done"}
              </span>
              <span>
                {publishedTotal} {lang === "hi" ? "प्रकाशित MCQ" : "published MCQs"}
              </span>
            </div>

            <div style={{ height: 5, borderRadius: 999, background: "rgba(148,163,184,0.18)", overflow: "hidden" }}>
              <div
                style={{
                  height: "100%",
                  width: `${pct}%`,
                  background: "linear-gradient(90deg, #f59e0b, #10b981)",
                }}
              />
            </div>
          </button>
        );
      })}
    </div>
  );
}
