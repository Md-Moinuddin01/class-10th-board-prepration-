"use client";

import { useState } from "react";
import { ArrowLeft, BookOpen, CheckCircle2, ChevronRight, RotateCcw, Search } from "lucide-react";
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
  const [chapterFilter, setChapterFilter] = useState<"all" | "ready" | "remaining">("all");
  const [chapterQuery, setChapterQuery] = useState("");

  const selectedSubject = subjects.find((s) => s.id === selectedSubjectId) || null;

  if (selectedSubject) {
    const subjChaptersAll = chapters.filter((c) => c.subject_id === selectedSubject.id);
    const readyCount = subjChaptersAll.filter((c) => c.published_count > 0).length;
    const qLower = chapterQuery.trim().toLowerCase();

    const subjChapters = subjChaptersAll.filter((c) => {
      if (chapterFilter === "ready" && c.published_count === 0) return false;
      if (chapterFilter === "remaining" && c.is_completed === 1) return false;
      if (
        qLower &&
        !c.title_en.toLowerCase().includes(qLower) &&
        !c.title_hi.toLowerCase().includes(qLower) &&
        !String(c.chapter_number).includes(qLower)
      ) {
        return false;
      }
      return true;
    });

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
            onClick={() => {
              setSelectedSubjectId(null);
              setChapterQuery("");
              setChapterFilter("all");
            }}
            className="btn-ghost"
            style={{ minHeight: 38, padding: "4px 10px", fontSize: 13, marginBottom: 8 }}
          >
            <ArrowLeft size={16} />
            {lang === "hi" ? "सभी विषय" : "All Subjects"}
          </button>
          <h1 style={{ margin: "0 0 4px", fontSize: 20, fontWeight: 800 }}>
            {lang === "hi" ? selectedSubject.name_hi : selectedSubject.name_en}
          </h1>
          <p style={{ margin: "0 0 10px", fontSize: 12, color: "var(--text-secondary)" }}>
            {lang === "hi" ? selectedSubject.book_hi : selectedSubject.book_en} •{" "}
            {subjChaptersAll.length} {lang === "hi" ? "अध्याय" : "Chapters"}
            {readyCount > 0
              ? ` • ${readyCount} ${lang === "hi" ? "अध्याय MCQ तैयार" : "MCQ ready"}`
              : ""}
          </p>

          {/* Search & quick filter pills */}
          <div style={{ position: "relative", marginBottom: 8 }}>
            <Search
              size={15}
              color="#94a3b8"
              style={{
                position: "absolute",
                left: 12,
                top: "50%",
                transform: "translateY(-50%)",
                pointerEvents: "none",
              }}
            />
            <input
              type="search"
              value={chapterQuery}
              onChange={(e) => setChapterQuery(e.target.value)}
              placeholder={lang === "hi" ? "अध्याय खोजें..." : "Filter chapters..."}
              className="field-input"
              style={{ minHeight: 40, paddingLeft: 36, fontSize: 14, borderRadius: 12 }}
            />
          </div>

          <div className="chip-scroll">
            <button
              type="button"
              onClick={() => setChapterFilter("all")}
              className={`filter-chip ${chapterFilter === "all" ? "active" : ""}`}
              style={{ minHeight: 34, fontSize: 12 }}
            >
              <span className="filter-chip-count">{subjChaptersAll.length}</span>
              <span>{lang === "hi" ? "सभी" : "All"}</span>
            </button>
            {readyCount > 0 ? (
              <button
                type="button"
                onClick={() => setChapterFilter("ready")}
                className={`filter-chip ${chapterFilter === "ready" ? "active" : ""}`}
                style={{ minHeight: 34, fontSize: 12 }}
              >
                <span className="filter-chip-count">{readyCount}</span>
                <span>{lang === "hi" ? "MCQ तैयार" : "MCQs Ready"}</span>
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => setChapterFilter("remaining")}
              className={`filter-chip ${chapterFilter === "remaining" ? "active" : ""}`}
              style={{ minHeight: 34, fontSize: 12 }}
            >
              <span className="filter-chip-count">
                {subjChaptersAll.filter((c) => c.is_completed === 0).length}
              </span>
              <span>{lang === "hi" ? "शेष" : "Incomplete"}</span>
            </button>
          </div>
        </div>

        {subjChapters.length === 0 ? (
          <div className="glass-card" style={{ textAlign: "center", padding: 20, fontSize: 13, color: "var(--text-secondary)" }}>
            {lang === "hi" ? "कोई मिलता अध्याय नहीं मिला।" : "No chapters match your current filter."}
          </div>
        ) : (
          Array.from(sections.entries()).map(([secKey, group]) => (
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
                      <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 6, marginBottom: 4 }}>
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
                        {ch.published_count > 0 ? (
                          <span
                            style={{
                              fontSize: 11,
                              fontWeight: 700,
                              color: "#6ee7b7",
                              background: "rgba(16, 185, 129, 0.14)",
                              padding: "2px 7px",
                              borderRadius: 6,
                            }}
                          >
                            {ch.published_count} MCQs
                          </span>
                        ) : null}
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

                      <div
                        style={{
                          fontSize: 15,
                          fontWeight: 700,
                          color: "var(--text-primary)",
                          overflowWrap: "anywhere",
                        }}
                      >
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
          ))
        )}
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

        <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 8, fontSize: 12 }}>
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
        const readyChapters = subChapters.filter((c) => c.published_count > 0).length;
        const pct = subChapters.length > 0 ? Math.round((completed / subChapters.length) * 100) : 0;
        const isInactiveElective = s.is_elective_pair === 1 && s.id !== secondLanguage;

        return (
          <button
            key={s.id}
            type="button"
            onClick={() => {
              setSelectedSubjectId(s.id);
              setChapterQuery("");
              setChapterFilter(readyChapters > 0 && readyChapters < subChapters.length ? "all" : "all");
            }}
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
              borderColor: publishedTotal > 0 ? "rgba(190, 242, 100, 0.25)" : "var(--border-subtle)",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
                <div
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: 12,
                    background: publishedTotal > 0 ? "rgba(190, 242, 100, 0.14)" : "var(--accent-amber-soft)",
                    color: publishedTotal > 0 ? "#bef264" : "var(--accent-amber)",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    flexShrink: 0,
                  }}
                >
                  <BookOpen size={20} />
                </div>
                <div style={{ minWidth: 0 }}>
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
              <ChevronRight size={18} color="#94a3b8" style={{ flexShrink: 0 }} />
            </div>

            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: "var(--text-muted)" }}>
              <span>
                {completed}/{subChapters.length} {lang === "hi" ? "अध्याय पूर्ण" : "chapters done"}
              </span>
              <span style={{ color: publishedTotal > 0 ? "#6ee7b7" : "var(--text-muted)", fontWeight: publishedTotal > 0 ? 700 : 500 }}>
                {publishedTotal > 0
                  ? `${publishedTotal} ${lang === "hi" ? "MCQ तैयार" : "MCQs Ready"} (${readyChapters} ch)`
                  : `0 ${lang === "hi" ? "प्रकाशित MCQ" : "published MCQs"}`}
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
