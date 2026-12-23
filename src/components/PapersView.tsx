"use client";

import { useEffect, useRef, useState } from "react";
import { Download, Eye, FileText, ArrowUpDown, X, ExternalLink } from "lucide-react";
import { Lang } from "@/lib/i18n";
import { SubjectItem } from "./SubjectsView";

interface PaperRecord {
  id: string;
  subject_id: string;
  year: number;
  shift: string;
  title: string;
  file_size: number | null;
  is_official: number;
  is_available: boolean;
  subject_name_en: string;
  subject_name_hi: string;
}

export function PapersView({
  lang,
  subjects,
}: {
  lang: Lang;
  subjects: SubjectItem[];
}) {
  const [subjectFilter, setSubjectFilter] = useState("all");
  const [yearFilter, setYearFilter] = useState("all");
  const [sortOrder, setSortOrder] = useState<"desc" | "asc">("desc");
  const [papers, setPapers] = useState<PaperRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewerPaper, setViewerPaper] = useState<PaperRecord | null>(null);
  const viewerDialogRef = useRef<HTMLDialogElement | null>(null);

  const years = Array.from({ length: 13 }, (_, i) => 2026 - i);

  async function fetchPapers() {
    const cacheKey = `jauhar_papers_v1_${subjectFilter}_${yearFilter}_${sortOrder}`;
    let hasCached = false;
    if (typeof window !== "undefined") {
      try {
        const cached = window.sessionStorage.getItem(cacheKey);
        if (cached) {
          setPapers(JSON.parse(cached));
          setLoading(false);
          hasCached = true;
        }
      } catch {
        // ignore cache error
      }
    }
    if (!hasCached) setLoading(true);
    try {
      const qs = new URLSearchParams({
        subjectId: subjectFilter,
        year: yearFilter,
        sort: sortOrder,
      });
      const res = await fetch(`/api/papers?${qs.toString()}`);
      if (res.ok) {
        const data = await res.json();
        const nextPapers = data.papers || [];
        setPapers(nextPapers);
        if (typeof window !== "undefined") {
          try {
            window.sessionStorage.setItem(cacheKey, JSON.stringify(nextPapers));
          } catch {
            // ignore quota
          }
        }
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchPapers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subjectFilter, yearFilter, sortOrder]);

  function openViewer(paper: PaperRecord) {
    setViewerPaper(paper);
    viewerDialogRef.current?.showModal();
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }} className="animate-enter">
      <div className="glass-card" style={{ padding: 14 }}>
        <h1 style={{ margin: "0 0 4px", fontSize: 19, fontWeight: 800 }}>
          {lang === "hi" ? "पिछले वर्षों के प्रश्न पत्र (2014–2026)" : "Previous Year Papers (2014–2026)"}
        </h1>
        <p style={{ margin: "0 0 12px", fontSize: 12, color: "var(--text-secondary)", lineHeight: 1.5 }}>
          {lang === "hi"
            ? "केवल अपलोड की गई वास्तविक आधिकारिक BSEB PDF फ़ाइलें ही यहाँ दिखती हैं। अनुपलब्ध पेपर 'अभी नहीं जोड़ा गया' दिखते हैं।"
            : "Only actual uploaded official BSEB PDF files are stored and served here. Missing years are marked 'Not added yet'."}
        </p>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          <div>
            <label htmlFor="paper-subject" className="field-label" style={{ display: "block", marginBottom: 4 }}>
              {lang === "hi" ? "विषय" : "Subject"}
            </label>
            <select
              id="paper-subject"
              value={subjectFilter}
              onChange={(e) => setSubjectFilter(e.target.value)}
              className="field-select"
              style={{ minHeight: 42, padding: "8px 10px", fontSize: 14 }}
            >
              <option value="all">{lang === "hi" ? "सभी विषय" : "All Subjects"}</option>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {lang === "hi" ? s.name_hi : s.name_en}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="paper-year" className="field-label" style={{ display: "block", marginBottom: 4 }}>
              {lang === "hi" ? "वर्ष" : "Year"}
            </label>
            <select
              id="paper-year"
              value={yearFilter}
              onChange={(e) => setYearFilter(e.target.value)}
              className="field-select"
              style={{ minHeight: 42, padding: "8px 10px", fontSize: 14 }}
            >
              <option value="all">{lang === "hi" ? "सभी वर्ष (2014–2026)" : "All (2014–2026)"}</option>
              {years.map((y) => (
                <option key={y} value={String(y)}>
                  {y}
                </option>
              ))}
            </select>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setSortOrder((s) => (s === "desc" ? "asc" : "desc"))}
          className="btn-secondary"
          style={{ width: "100%", marginTop: 8, minHeight: 40, fontSize: 13 }}
        >
          <ArrowUpDown size={15} />
          <span>
            {sortOrder === "desc"
              ? lang === "hi"
                ? "क्रम: नवीनतम पहले (2026 → 2014)"
                : "Sort: Newest First (2026 → 2014)"
              : lang === "hi"
              ? "क्रम: सबसे पुराना पहले (2014 → 2026)"
              : "Sort: Oldest First (2014 → 2026)"}
          </span>
        </button>
      </div>

      {loading ? (
        <div className="glass-card" style={{ textAlign: "center", padding: 24, color: "var(--text-secondary)" }}>
          {lang === "hi" ? "पेपर सूची लोड हो रही है..." : "Loading paper catalog..."}
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {papers.map((p) => (
            <div
              key={p.id}
              className="glass-card"
              style={{
                padding: 13,
                display: "flex",
                flexDirection: "column",
                gap: 8,
                borderColor: p.is_available ? "rgba(16, 185, 129, 0.4)" : "var(--border-subtle)",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
                <div style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
                  <FileText
                    size={20}
                    color={p.is_available ? "#10b981" : "#64748b"}
                    style={{ marginTop: 2, flexShrink: 0 }}
                  />
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 700 }}>{p.title}</div>
                    <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 2 }}>
                      {lang === "hi" ? p.subject_name_hi : p.subject_name_en} • {p.year} • {p.shift}
                      {p.file_size ? ` • ${(p.file_size / (1024 * 1024)).toFixed(2)} MB` : ""}
                    </div>
                  </div>
                </div>

                {!p.is_available ? (
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 600,
                      color: "#94a3b8",
                      background: "rgba(148, 163, 184, 0.14)",
                      padding: "4px 8px",
                      borderRadius: 999,
                      whiteSpace: "nowrap",
                    }}
                  >
                    {lang === "hi" ? "अभी नहीं जोड़ा गया" : "Not added yet"}
                  </span>
                ) : null}
              </div>

              {p.is_available ? (
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                  <button
                    type="button"
                    onClick={() => openViewer(p)}
                    className="btn-primary"
                    style={{ minHeight: 40, fontSize: 13 }}
                  >
                    <Eye size={15} />
                    <span>{lang === "hi" ? "ऐप में देखें" : "View PDF"}</span>
                  </button>
                  <a
                    href={`/api/papers/${p.id}/file?download=1`}
                    className="btn-secondary"
                    style={{ minHeight: 40, fontSize: 13, textDecoration: "none" }}
                  >
                    <Download size={15} />
                    <span>{lang === "hi" ? "डाउनलोड" : "Download"}</span>
                  </a>
                </div>
              ) : null}
            </div>
          ))}
        </div>
      )}

      {/* In-App PDF Viewer Dialog */}
      <dialog
        ref={viewerDialogRef}
        className="app-dialog"
        style={{ maxWidth: 720, width: "calc(100% - 16px)", padding: 12 }}
        aria-labelledby="pdf-viewer-title"
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 8 }}>
          <h2 id="pdf-viewer-title" style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>
            {viewerPaper?.title || "PDF Viewer"}
          </h2>
          <div style={{ display: "flex", gap: 6 }}>
            {viewerPaper ? (
              <a
                href={`/api/papers/${viewerPaper.id}/file`}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-secondary"
                style={{ minHeight: 36, padding: "6px 10px", fontSize: 12, textDecoration: "none" }}
              >
                <ExternalLink size={14} /> Open
              </a>
            ) : null}
            <button
              type="button"
              onClick={() => viewerDialogRef.current?.close()}
              className="btn-ghost"
              style={{ minHeight: 36, padding: 6 }}
              aria-label="Close PDF viewer"
            >
              <X size={18} />
            </button>
          </div>
        </div>
        {viewerPaper ? (
          <>
            <iframe
              title={viewerPaper.title}
              src={`/api/papers/${viewerPaper.id}/file#view=FitH`}
              style={{
                width: "100%",
                height: "64dvh",
                border: "1px solid var(--border-subtle)",
                borderRadius: 10,
                background: "#1e293b",
              }}
            />
            <div
              style={{
                marginTop: 8,
                display: "grid",
                gridTemplateColumns: "1fr 1fr",
                gap: 8,
              }}
            >
              <a
                href={`/api/papers/${viewerPaper.id}/file`}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-primary"
                style={{ minHeight: 40, fontSize: 13, textDecoration: "none" }}
              >
                <ExternalLink size={15} />
                <span>{lang === "hi" ? "पूरी स्क्रीन में खोलें" : "Open Fullscreen"}</span>
              </a>
              <a
                href={`/api/papers/${viewerPaper.id}/file?download=1`}
                className="btn-secondary"
                style={{ minHeight: 40, fontSize: 13, textDecoration: "none" }}
              >
                <Download size={15} />
                <span>{lang === "hi" ? "PDF डाउनलोड करें" : "Download PDF"}</span>
              </a>
            </div>
          </>
        ) : null}
      </dialog>
    </div>
  );
}
