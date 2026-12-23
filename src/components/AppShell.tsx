"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  BookOpen,
  Flame,
  LogOut,
  Settings,
  Target,
  X,
  Image as ImageIcon,
  Home,
  FileText,
  Calendar,
  Sparkles,
  Search,
  SlidersHorizontal,
  ArrowUpRight,
  Bell,
  GraduationCap,
  ShieldCheck,
  User,
} from "lucide-react";
import { Lang, UI_TEXT } from "@/lib/i18n";
import { AuthUser } from "@/lib/auth";
import { normalizeWallpaperChoice, WALLPAPER_FOCUS, WALLPAPER_IDS } from "@/lib/wallpapers";
import { signOutFirebase } from "@/lib/firebase";
import {
  loadUserRestoreBundleFromFirestore,
  syncUserSummaryToFirestore,
} from "@/lib/firestore-sync";
import { WallpaperLayer } from "./WallpaperLayer";
import { InstallAppButton } from "./InstallAppButton";
import { ProgressRing } from "./ProgressRing";
import { PracticeView } from "./PracticeView";
import { AuthScreen } from "./AuthScreen";
import { SubjectsView } from "./SubjectsView";
import { PapersView } from "./PapersView";
import { CalendarPlanView } from "./CalendarPlanView";
import { AskDoubtView } from "./AskDoubtView";
import { ProfileAnalyticsView } from "./ProfileAnalyticsView";

interface DashboardData {
  summary: {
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
  };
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
  subjects: Array<{
    id: string;
    name_en: string;
    name_hi: string;
    book_en: string;
    book_hi: string;
    is_elective_pair: number;
  }>;
  chapters: Array<{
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
  }>;
  resume?: {
    lastTab?: string;
    lastChapterId?: string;
  };
  timing?: {
    activeSeconds: number;
    openCount: number;
    openTimestamps: string[];
  };
  studyDates?: Array<{
    studyDate: string;
    questionsAnswered: number;
  }>;
}

function getGreeting(lang: Lang): string {
  const hr = new Date().getHours();
  if (lang === "hi") {
    if (hr < 12) return "सुप्रभात";
    if (hr < 17) return "नमस्कार";
    return "शुभ संध्या";
  }
  if (hr < 12) return "Good Morning";
  if (hr < 17) return "Good Afternoon";
  return "Good Evening";
}

function getNext6Days() {
  const days: Array<{ label: string; dateNum: string; isToday: boolean }> = [];
  const weekdayFmt = new Intl.DateTimeFormat("en-US", { weekday: "short" });
  const now = new Date();
  for (let i = 0; i < 6; i++) {
    const d = new Date(now.getTime() + i * 86400000);
    days.push({
      label: i === 0 ? "Today" : weekdayFmt.format(d),
      dateNum: String(d.getDate()),
      isToday: i === 0,
    });
  }
  return days;
}

export function AppShell({
  initialUser,
  initialDashboard = null,
  googleEnabled,
  initialError,
}: {
  initialUser: AuthUser | null;
  initialDashboard?: DashboardData | null;
  googleEnabled: boolean;
  initialError?: string | null;
}) {
  const [user, setUser] = useState<AuthUser | null>(initialUser);
  const [lang, setLang] = useState<Lang>(initialUser?.preferred_lang || "en");
  const [wallpaperChoice, setWallpaperChoice] = useState<number>(
    normalizeWallpaperChoice(initialUser?.wallpaper_choice)
  );
  const [dashboard, setDashboard] = useState<DashboardData | null>(initialDashboard);
  const [activeTab, setActiveTab] = useState<"home" | "subjects" | "papers" | "calendar" | "doubt" | "profile">("home");
  const [activeChapterId, setActiveChapterId] = useState<string | null>(null);
  const [homeSubjectFilter, setHomeSubjectFilter] = useState<string>("math");
  const [searchQuery, setSearchQuery] = useState("");
  const settingsDialogRef = useRef<HTMLDialogElement | null>(null);
  const initialDashConsumedRef = useRef<boolean>(Boolean(initialDashboard));
  const appOpenSentForRef = useRef<string | null>(null);
  const firestoreRestoredForRef = useRef<string | null>(null);
  const navSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const navRestoredRef = useRef<boolean>(false);

  const t = UI_TEXT[lang];
  const weekDays = useMemo(() => getNext6Days(), []);

  useEffect(() => {
    document.documentElement.lang = lang === "hi" ? "hi" : "en";
  }, [lang]);

  // Restore last active tab & chapter across browser/app closes (localStorage + server resume)
  useEffect(() => {
    if (!user || typeof window === "undefined" || navRestoredRef.current) return;
    try {
      const localKey = `jauhar_nav_state_${user.id}`;
      const saved =
        window.localStorage.getItem(localKey) || window.sessionStorage.getItem("jauhar_nav_state");
      const source = saved
        ? (JSON.parse(saved) as { tab?: string; chapterId?: string | null })
        : dashboard?.resume
        ? { tab: dashboard.resume.lastTab, chapterId: dashboard.resume.lastChapterId }
        : null;
      if (source) {
        if (
          source.tab === "home" ||
          source.tab === "subjects" ||
          source.tab === "papers" ||
          source.tab === "calendar" ||
          source.tab === "doubt" ||
          source.tab === "profile"
        ) {
          setActiveTab(source.tab);
        }
        if (typeof source.chapterId === "string" && source.chapterId) {
          setActiveChapterId(source.chapterId);
        }
        navRestoredRef.current = true;
      }
    } catch {
      // ignore invalid storage
    }
  }, [user?.id, dashboard?.resume?.lastTab, dashboard?.resume?.lastChapterId]);

  useEffect(() => {
    if (!user || typeof window === "undefined") return;
    try {
      window.localStorage.setItem(
        `jauhar_nav_state_${user.id}`,
        JSON.stringify({ tab: activeTab, chapterId: activeChapterId })
      );
    } catch {
      // ignore quota errors
    }

    if (navSyncTimerRef.current) clearTimeout(navSyncTimerRef.current);
    navSyncTimerRef.current = setTimeout(() => {
      fetch("/api/activity/ping", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          event: "nav",
          lastTab: activeTab,
          lastChapterId: activeChapterId,
        }),
      }).catch(() => {});

      syncUserSummaryToFirestore({
        name: user.name,
        email: user.email,
        preferredLang: lang,
        secondLanguage: user.second_language,
        lastTab: activeTab,
        lastChapterId: activeChapterId,
        summary: dashboard?.summary,
      }).catch(() => {});
    }, 350);

    return () => {
      if (navSyncTimerRef.current) clearTimeout(navSyncTimerRef.current);
    };
  }, [user?.id, activeTab, activeChapterId]);

  // Restore & sync Cloud Firestore progress + local completion/score/streak on app open
  useEffect(() => {
    if (!user?.id || firestoreRestoredForRef.current === user.id) return;
    firestoreRestoredForRef.current = user.id;

    (async () => {
      const bundle = await loadUserRestoreBundleFromFirestore();
      if (!bundle) return;

      const hasChapters = bundle.chapterDocs.length > 0;
      const hasStudyDates = Boolean(bundle.userDoc?.studyDates?.length);
      const serverAnswered = dashboard?.summary.totalAnswered ?? 0;
      const fsAnswered = bundle.userDoc?.summary?.totalAnswered ?? 0;
      const serverSec = dashboard?.timing?.activeSeconds ?? 0;
      const fsSec = bundle.userDoc?.timing?.activeSeconds ?? 0;

      if (hasChapters || hasStudyDates || fsAnswered > serverAnswered || fsSec > serverSec) {
        const res = await fetch("/api/practice/restore", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            lastTab: bundle.userDoc?.lastTab,
            lastChapterId: bundle.userDoc?.lastChapterId,
            timing: bundle.userDoc?.timing,
            studyDates: bundle.userDoc?.studyDates,
            chapters: bundle.chapterDocs.map((c) => ({
              chapterId: c.chapterId,
              isCompleted: c.isCompleted,
              attempts: c.attempts,
              sessions: c.sessions,
            })),
          }),
        }).catch(() => null);

        if (res?.ok) {
          const restored = await res.json().catch(() => ({}));
          if ((restored.restoredAttempts ?? 0) > 0 || (restored.restoredChapters ?? 0) > 0 || fsSec > serverSec) {
            const dashRes = await fetch("/api/dashboard", { cache: "no-store" });
            if (dashRes.ok) {
              const d = await dashRes.json();
              setDashboard(d);
              try {
                window.localStorage.setItem(`jauhar_dash_v1_${user.id}`, JSON.stringify(d));
              } catch {
                // ignore
              }
            }
          }
        }
      }
    })().catch(() => {});
  }, [user?.id, dashboard?.summary.totalAnswered, dashboard?.timing?.activeSeconds]);

  // Mirror latest server dashboard summary, timing, & studyDates to Cloud Firestore
  useEffect(() => {
    if (!user?.id || !dashboard) return;
    syncUserSummaryToFirestore({
      name: user.name,
      email: user.email,
      preferredLang: lang,
      secondLanguage: user.second_language,
      lastTab: activeTab,
      lastChapterId: activeChapterId,
      summary: dashboard.summary,
      timing: dashboard.timing,
      studyDates: dashboard.studyDates,
    }).catch(() => {});
  }, [
    user?.id,
    dashboard?.summary.completedChapters,
    dashboard?.summary.totalAnswered,
    dashboard?.summary.totalCorrect,
    dashboard?.summary.studyStreak,
    dashboard?.timing?.activeSeconds,
  ]);

  async function refreshSessionAndDashboard() {
    const meRes = await fetch("/api/auth/me");
    const meData = await meRes.json();
    if (!meData.user) {
      setUser(null);
      setDashboard(null);
      return;
    }
    setUser(meData.user);
    setLang(meData.user.preferred_lang);
    setWallpaperChoice(normalizeWallpaperChoice(meData.user.wallpaper_choice));

    const dashRes = await fetch("/api/dashboard");
    if (dashRes.ok) {
      const d = await dashRes.json();
      setDashboard(d);
      try {
        window.localStorage.setItem(`jauhar_dash_v1_${meData.user.id}`, JSON.stringify(d));
      } catch {
        // ignore quota
      }
    }
  }

  useEffect(() => {
    if (user) {
      if (initialDashConsumedRef.current && dashboard) {
        initialDashConsumedRef.current = false;
        try {
          window.localStorage.setItem(`jauhar_dash_v1_${user.id}`, JSON.stringify(dashboard));
        } catch {
          // ignore
        }
      } else {
        try {
          const cached = window.localStorage.getItem(`jauhar_dash_v1_${user.id}`);
          if (cached && !dashboard) {
            setDashboard(JSON.parse(cached));
          }
        } catch {
          // ignore
        }
        fetch("/api/dashboard")
          .then((r) => (r.ok ? r.json() : null))
          .then((d) => {
            if (d) {
              setDashboard(d);
              try {
                window.localStorage.setItem(`jauhar_dash_v1_${user.id}`, JSON.stringify(d));
              } catch {
                // ignore
              }
            }
          });
      }

      // Silently re-sync existing phone push subscription when app opens
      if (
        typeof window !== "undefined" &&
        "Notification" in window &&
        Notification.permission === "granted" &&
        "serviceWorker" in navigator
      ) {
        navigator.serviceWorker.ready
          .then((reg) => reg.pushManager.getSubscription())
          .then((sub) => {
            if (sub) {
              return fetch("/api/push", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ subscription: sub.toJSON() }),
              });
            }
          })
          .catch(() => {});
      }
    }
  }, [user]);

  // Track exact app opens + active usage duration (30s heartbeat while visible)
  useEffect(() => {
    if (!user?.id) return;
    const shouldRecordOpen = appOpenSentForRef.current !== user.id;
    if (shouldRecordOpen) {
      appOpenSentForRef.current = user.id;
    }

    fetch("/api/activity/ping", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        event: shouldRecordOpen ? "app_open" : "heartbeat",
        addSeconds: 0,
      }),
    }).catch(() => {});

    const timer = setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState === "visible") {
        fetch("/api/activity/ping", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ event: "heartbeat", addSeconds: 30 }),
        })
          .then((r) => (r.ok ? r.json() : null))
          .then((resData) => {
            if (resData && typeof resData.activeSeconds === "number") {
              setDashboard((prev) =>
                prev
                  ? {
                      ...prev,
                      timing: {
                        activeSeconds: resData.activeSeconds,
                        openCount: resData.openCount ?? prev.timing?.openCount ?? 1,
                        openTimestamps: prev.timing?.openTimestamps ?? [],
                      },
                    }
                  : prev
              );
            }
          })
          .catch(() => {});
      }
    }, 30_000);

    return () => clearInterval(timer);
  }, [user?.id]);

  async function toggleLanguage() {
    const nextLang: Lang = lang === "en" ? "hi" : "en";
    setLang(nextLang);
    if (user) {
      await fetch("/api/auth/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ preferred_lang: nextLang }),
      });
    }
  }

  async function updateWallpaper(choice: number) {
    setWallpaperChoice(choice);
    if (user) {
      await fetch("/api/auth/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ wallpaper_choice: choice }),
      });
    }
  }

  async function updateSecondLanguage(next: "sanskrit" | "urdu") {
    if (!user) return;
    setUser({ ...user, second_language: next });
    await fetch("/api/auth/me", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ second_language: next }),
    });
    const dashRes = await fetch("/api/dashboard");
    if (dashRes.ok) setDashboard(await dashRes.json());
  }

  async function handleLogout() {
    if (typeof window !== "undefined") {
      try {
        window.sessionStorage.removeItem("jauhar_nav_state");
        if (user?.id) window.localStorage.removeItem(`jauhar_nav_state_${user.id}`);
      } catch {
        // ignore
      }
    }
    await Promise.all([
      fetch("/api/auth/logout", { method: "POST" }),
      signOutFirebase(),
    ]);
    setUser(null);
    setDashboard(null);
    setActiveChapterId(null);
    setActiveTab("home");
    settingsDialogRef.current?.close();
  }

  function navigateWithTransition(fn: () => void) {
    if (typeof document !== "undefined" && "startViewTransition" in document) {
      (document as unknown as { startViewTransition: (cb: () => void) => void }).startViewTransition(fn);
    } else {
      fn();
    }
  }

  if (!user) {
    return (
      <>
        <WallpaperLayer choice={wallpaperChoice} />
        <AuthScreen
          lang={lang}
          onToggleLang={toggleLanguage}
          googleEnabled={googleEnabled}
          onAuthenticated={refreshSessionAndDashboard}
          initialError={initialError}
        />
      </>
    );
  }

  const visibleSubjects = (dashboard?.subjects || []).filter(
    (s) => s.is_elective_pair === 0 || s.id === user.second_language
  );

  // Featured ticket chapter (based on selected chip on Home, preferring published/unfinished chapters)
  const filterPool = (dashboard?.chapters || []).filter((c) => c.subject_id === homeSubjectFilter);
  const ticketChapter =
    filterPool.find((c) => c.published_count > 0 && c.is_completed === 0) ||
    filterPool.find((c) => c.published_count > 0) ||
    filterPool[0] ||
    dashboard?.chapters.find((c) => c.id === "math-core-ch-1");

  const searchResults = searchQuery.trim()
    ? (dashboard?.chapters || [])
        .filter((c) => {
          const q = searchQuery.trim().toLowerCase();
          return (
            c.title_en.toLowerCase().includes(q) ||
            c.title_hi.toLowerCase().includes(q) ||
            c.section_en.toLowerCase().includes(q)
          );
        })
        .slice(0, 6)
    : [];

  return (
    <>
      <WallpaperLayer choice={wallpaperChoice} />
      <div className="app-shell">
        {/* Reference-style Clean Header with Avatar + Greeting + Circular Icon Buttons */}
        <header className="app-header">
          <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
            <button
              type="button"
              onClick={() =>
                navigateWithTransition(() => {
                  setActiveChapterId(null);
                  setActiveTab("profile");
                })
              }
              aria-label="Open profile analytics"
              style={{
                width: 42,
                height: 42,
                borderRadius: "50%",
                padding: 0,
                border: "2px solid rgba(255, 90, 31, 0.7)",
                overflow: "hidden",
                cursor: "pointer",
                flexShrink: 0,
                background: "#111318",
              }}
            >
              <img
                src={`/wallpapers/jauhar-bg-${wallpaperChoice}.webp`}
                alt={user.name}
                style={{
                  width: "100%",
                  height: "100%",
                  objectFit: "cover",
                  objectPosition: WALLPAPER_FOCUS[wallpaperChoice]?.thumbPos || "50% 50%",
                }}
              />
            </button>
            <div style={{ minWidth: 0 }}>
              <div
                style={{
                  fontSize: 15,
                  fontWeight: 800,
                  color: "#f8fafc",
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }}
              >
                {getGreeting(lang)}, {user.name}
              </div>
              <div
                style={{
                  fontSize: 11,
                  color: "#94a3b8",
                  display: "flex",
                  alignItems: "center",
                  gap: 4,
                }}
              >
                <GraduationCap size={12} color="#ff5a1f" aria-hidden="true" />
                <span>BSEB Class 10 • 2027</span>
              </div>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 5, flexShrink: 0 }}>
            {user.role === "admin" ? (
              <Link
                href="/admin"
                className="icon-circle-btn"
                style={{
                  width: "auto",
                  padding: "0 9px",
                  height: 38,
                  fontSize: 11,
                  fontWeight: 800,
                  gap: 4,
                  textDecoration: "none",
                  borderColor: "rgba(255, 90, 31, 0.5)",
                  color: "#fcd34d",
                }}
                aria-label="Open Admin Dashboard"
              >
                <ShieldCheck size={14} color="#ff5a1f" />
                <span>Admin</span>
              </Link>
            ) : null}
            <InstallAppButton lang={lang} />
            <button
              type="button"
              onClick={toggleLanguage}
              className="icon-circle-btn"
              style={{ width: "auto", height: 38, padding: "0 10px", fontSize: 11, fontWeight: 800 }}
              aria-label="Toggle Hindi or English"
            >
              {lang === "en" ? "हिं" : "EN"}
            </button>
            <button
              type="button"
              onClick={() =>
                navigateWithTransition(() => {
                  setActiveChapterId(null);
                  setActiveTab("calendar");
                })
              }
              className="icon-circle-btn"
              style={{ width: 38, height: 38 }}
              aria-label="Reminders and Schedule"
            >
              <Bell size={16} />
            </button>
            <button
              type="button"
              onClick={() => settingsDialogRef.current?.showModal()}
              className="icon-circle-btn"
              style={{ width: 38, height: 38 }}
              aria-label="Account Settings"
            >
              <Settings size={16} />
            </button>
          </div>
        </header>

        <main className="main-content">
          {activeChapterId ? (
            <PracticeView
              chapterId={activeChapterId}
              lang={lang}
              onBack={() => navigateWithTransition(() => setActiveChapterId(null))}
              onSelectChapter={(nextChId) =>
                navigateWithTransition(() => setActiveChapterId(nextChId))
              }
              onProgressUpdated={() => {
                fetch("/api/dashboard", { cache: "no-store" })
                  .then((r) => (r.ok ? r.json() : null))
                  .then((d) => {
                    if (d) {
                      setDashboard(d);
                      try {
                        window.localStorage.setItem(`jauhar_dash_v1_${user.id}`, JSON.stringify(d));
                      } catch {
                        // ignore quota
                      }
                    }
                  });
              }}
            />
          ) : activeTab !== "home" && activeTab !== "calendar" && !dashboard ? (
            <div className="glass-card animate-enter" style={{ textAlign: "center", padding: 32 }}>
              <p style={{ margin: 0, color: "var(--text-secondary)", fontSize: 14 }}>
                {lang === "hi" ? "डेटा लोड हो रहा है..." : "Loading your study workspace..."}
              </p>
            </div>
          ) : activeTab === "subjects" && dashboard ? (
            <SubjectsView
              lang={lang}
              subjects={dashboard.subjects}
              chapters={dashboard.chapters}
              secondLanguage={user.second_language}
              onSelectChapter={(chId) => navigateWithTransition(() => setActiveChapterId(chId))}
              onChangeSecondLanguage={updateSecondLanguage}
            />
          ) : activeTab === "papers" && dashboard ? (
            <PapersView lang={lang} subjects={dashboard.subjects} />
          ) : activeTab === "calendar" ? (
            <CalendarPlanView
              lang={lang}
              studentName={user.name}
              onSelectChapter={(chId) => navigateWithTransition(() => setActiveChapterId(chId))}
            />
          ) : activeTab === "doubt" && dashboard ? (
            <AskDoubtView
              lang={lang}
              subjects={dashboard.subjects}
              chapters={dashboard.chapters}
            />
          ) : activeTab === "profile" && dashboard ? (
            <ProfileAnalyticsView
              user={user}
              lang={lang}
              wallpaperChoice={wallpaperChoice}
              summary={dashboard.summary}
              subjects={dashboard.subjects}
              chapters={dashboard.chapters}
              weakChapters={dashboard.weakChapters}
              onOpenChapter={(chId) => navigateWithTransition(() => setActiveChapterId(chId))}
            />
          ) : (
            <>
              {/* 1. Reference-style Two-Tone Bold Headline */}
              <section className="animate-enter" style={{ padding: "2px 2px 0" }}>
                <h1
                  style={{
                    margin: 0,
                    fontSize: 28,
                    lineHeight: 1.12,
                    fontWeight: 800,
                    letterSpacing: "-0.02em",
                  }}
                >
                  {lang === "hi" ? (
                    <>
                      सिलेबस पूरा करें,
                      <br />
                      <span style={{ color: "var(--accent-orange)" }}>मैट्रिक 2027 जीतें।</span>
                    </>
                  ) : (
                    <>
                      Master your syllabus,
                      <br />
                      <span style={{ color: "var(--accent-orange)" }}>top Matric 2027.</span>
                    </>
                  )}
                </h1>
                <p style={{ margin: "6px 0 0", fontSize: 13, color: "var(--text-secondary)" }}>
                  {dashboard
                    ? lang === "hi"
                      ? `परीक्षा में ${dashboard.summary.daysLeft} दिन शेष • ${dashboard.summary.totalChapters} अध्याय`
                      : `${dashboard.summary.daysLeft} days to 17 Feb exam • ${dashboard.summary.totalChapters} chapters`
                    : t.appSubtitle}
                </p>
              </section>

              {/* 2. Reference-style Search Pill + Dark Filter Square */}
              <section className="animate-enter" style={{ display: "flex", gap: 8, alignItems: "center" }}>
                <div style={{ position: "relative", flex: 1 }}>
                  <Search
                    size={17}
                    color="#94a3b8"
                    style={{ position: "absolute", left: 15, top: "50%", transform: "translateY(-50%)", pointerEvents: "none" }}
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={lang === "hi" ? "अध्याय या विषय खोजें..." : "Search chapters or topics..."}
                    aria-label="Search chapters"
                    className="field-input"
                    style={{
                      borderRadius: 999,
                      paddingLeft: 42,
                      background: "rgba(18, 22, 31, 0.88)",
                    }}
                  />
                </div>
                <button
                  type="button"
                  onClick={() =>
                    navigateWithTransition(() => {
                      setActiveChapterId(null);
                      setActiveTab("subjects");
                    })
                  }
                  aria-label="Browse all subjects"
                  style={{
                    width: 48,
                    height: 48,
                    borderRadius: 16,
                    border: "1px solid var(--border-strong)",
                    background: "#11141c",
                    color: "#f8fafc",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    cursor: "pointer",
                    flexShrink: 0,
                  }}
                >
                  <SlidersHorizontal size={18} />
                </button>
              </section>

              {/* Live Chapter Search Results */}
              {searchQuery.trim() ? (
                <section className="glass-card animate-enter" style={{ padding: 12, display: "flex", flexDirection: "column", gap: 8 }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: "var(--accent-lime)" }}>
                    {searchResults.length} {lang === "hi" ? "परिणाम मिले" : "matching chapters"}
                  </div>
                  {searchResults.length === 0 ? (
                    <div style={{ fontSize: 13, color: "var(--text-muted)" }}>
                      {lang === "hi" ? "कोई अध्याय नहीं मिला।" : "No matching chapters found."}
                    </div>
                  ) : (
                    searchResults.map((ch) => (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() => navigateWithTransition(() => setActiveChapterId(ch.id))}
                        className="btn-secondary"
                        style={{ justifyContent: "space-between", borderRadius: 14, width: "100%", textAlign: "left" }}
                      >
                        <span style={{ fontSize: 13 }}>
                          Ch {ch.chapter_number}: {lang === "hi" ? ch.title_hi : ch.title_en}
                        </span>
                        <span style={{ fontSize: 11, color: "var(--accent-lime)" }}>
                          {ch.published_count} MCQs
                        </span>
                      </button>
                    ))
                  )}
                </section>
              ) : null}

              {/* 3. Hero Striped Dark Stats Card (Reference Right Screen "Tonight's Earnings") */}
              <section className="hero-stats-card animate-enter" aria-label="Exam Readiness Summary">
                <div style={{ fontSize: 13, fontWeight: 700, color: "var(--text-secondary)", marginBottom: 12 }}>
                  {lang === "hi" ? "मैट्रिक 2027 तैयारी स्कोर" : "Matric 2027 Readiness"}
                </div>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16 }}>
                  <ProgressRing
                    value={dashboard?.summary.syllabusPct ?? 0}
                    size={112}
                    strokeWidth={11}
                    color="#bef264"
                    label={`${dashboard?.summary.syllabusPct ?? 0}%`}
                    sublabel={lang === "hi" ? "सिलेबस पूर्ण" : "syllabus"}
                  />

                  <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 10 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      <div className="icon-circle-btn" style={{ width: 32, height: 32, background: "rgba(255,255,255,0.06)" }}>
                        <BookOpen size={15} color="#cbd5e1" />
                      </div>
                      <div>
                        <div style={{ fontSize: 15, fontWeight: 800 }}>
                          {dashboard?.summary.completedChapters ?? 0}/{dashboard?.summary.totalChapters ?? 0}
                        </div>
                        <div style={{ fontSize: 11, color: "var(--text-muted)" }}>{t.syllabusDone}</div>
                      </div>
                    </div>

                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      <div className="icon-circle-btn" style={{ width: 32, height: 32, background: "rgba(255,255,255,0.06)" }}>
                        <Target size={15} color="#bef264" />
                      </div>
                      <div>
                        <div style={{ fontSize: 15, fontWeight: 800 }}>
                          {dashboard?.summary.accuracyPct ?? 0}%
                        </div>
                        <div style={{ fontSize: 11, color: "var(--text-muted)" }}>
                          {t.accuracy} ({dashboard?.summary.totalCorrect ?? 0}/{dashboard?.summary.totalAnswered ?? 0})
                        </div>
                      </div>
                    </div>

                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      <div className="icon-circle-btn" style={{ width: 32, height: 32, background: "rgba(255,255,255,0.06)" }}>
                        <Flame size={15} color="#ff5a1f" />
                      </div>
                      <div>
                        <div style={{ fontSize: 15, fontWeight: 800 }}>
                          {dashboard?.summary.studyStreak ?? 0} {t.daysUnit}
                        </div>
                        <div style={{ fontSize: 11, color: "var(--text-muted)" }}>{t.streak}</div>
                      </div>
                    </div>
                  </div>
                </div>
              </section>

              {/* 4. "This week" 6-Day Strip (Reference Left Screen) */}
              <section className="animate-enter">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                  <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>
                    {lang === "hi" ? "इस सप्ताह" : "This week"}
                  </h2>
                  <button
                    type="button"
                    onClick={() =>
                      navigateWithTransition(() => {
                        setActiveChapterId(null);
                        setActiveTab("calendar");
                      })
                    }
                    style={{
                      background: "transparent",
                      border: 0,
                      color: "var(--text-secondary)",
                      fontSize: 12,
                      fontWeight: 600,
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 4,
                      cursor: "pointer",
                    }}
                  >
                    <Calendar size={13} />
                    <span>{lang === "hi" ? "पूरा कैलेंडर" : "Full calendar"}</span>
                  </button>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "repeat(6, 1fr)", gap: 6 }}>
                  {weekDays.map((d) => (
                    <button
                      key={d.dateNum}
                      type="button"
                      onClick={() =>
                        navigateWithTransition(() => {
                          setActiveChapterId(null);
                          setActiveTab("calendar");
                        })
                      }
                      style={{
                        padding: "9px 4px",
                        borderRadius: 18,
                        border: d.isToday
                          ? "1px solid rgba(255, 90, 31, 0.7)"
                          : "1px solid var(--border-subtle)",
                        background: d.isToday ? "#141821" : "rgba(16, 19, 27, 0.65)",
                        color: "#f8fafc",
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "center",
                        gap: 3,
                        cursor: "pointer",
                      }}
                    >
                      <span style={{ fontSize: 10, color: d.isToday ? "#f8fafc" : "var(--text-muted)", fontWeight: 600 }}>
                        {d.label}
                      </span>
                      <span style={{ fontSize: 16, fontWeight: 800 }}>{d.dateNum}</span>
                      <span
                        style={{
                          minWidth: 20,
                          height: 18,
                          padding: "0 5px",
                          borderRadius: 999,
                          background: d.isToday ? "var(--accent-orange)" : "rgba(255,255,255,0.08)",
                          color: d.isToday ? "#fff" : "var(--text-muted)",
                          fontSize: 10,
                          fontWeight: 700,
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                        }}
                      >
                        {d.isToday ? (dashboard?.summary.todayQuestions ?? 0) : "•"}
                      </span>
                    </button>
                  ))}
                </div>
              </section>

              {/* 5. Horizontal Subject Chips with Count Badges ("Tonight's Shifts" layout) */}
              <section className="animate-enter">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                  <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>
                    {lang === "hi" ? "अध्याय अभ्यास" : "Chapter Practice"}
                  </h2>
                  <button
                    type="button"
                    onClick={() =>
                      navigateWithTransition(() => {
                        setActiveChapterId(null);
                        setActiveTab("subjects");
                      })
                    }
                    style={{
                      background: "transparent",
                      border: 0,
                      color: "var(--text-secondary)",
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    {lang === "hi" ? "सभी देखें" : "View All"}
                  </button>
                </div>

                <div className="chip-scroll">
                  {visibleSubjects.map((s) => {
                    const count = (dashboard?.chapters || []).filter((c) => c.subject_id === s.id).length;
                    const active = homeSubjectFilter === s.id;
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setHomeSubjectFilter(s.id)}
                        className={`filter-chip ${active ? "active" : ""}`}
                      >
                        <span className="filter-chip-count">{count}</span>
                        <span>{lang === "hi" ? s.name_hi : s.name_en}</span>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* 6. Signature Vibrant Tangerine-Orange Ticket Card */}
              {ticketChapter ? (
                <section className="ticket-card animate-enter" aria-labelledby="ticket-ch-title">
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 10 }}>
                    <span
                      style={{
                        background: "#111318",
                        color: "#ffffff",
                        fontSize: 11,
                        fontWeight: 700,
                        padding: "4px 10px",
                        borderRadius: 999,
                      }}
                    >
                      {ticketChapter.published_count} / {ticketChapter.target_mcq_count} MCQs
                    </span>
                    <span
                      style={{
                        background: "rgba(17, 19, 24, 0.20)",
                        color: "#111318",
                        fontSize: 11,
                        fontWeight: 800,
                        padding: "4px 10px",
                        borderRadius: 999,
                      }}
                    >
                      Ch {ticketChapter.chapter_number} •{" "}
                      {ticketChapter.published_count > 0
                        ? lang === "hi"
                          ? "अभ्यास तैयार"
                          : "Ready"
                        : lang === "hi"
                        ? "0 प्रश्न"
                        : "Not populated"}
                    </span>
                  </div>

                  <h3
                    id="ticket-ch-title"
                    style={{ margin: "0 0 4px", fontSize: 21, fontWeight: 900, color: "#111318", lineHeight: 1.2 }}
                  >
                    {lang === "hi" ? ticketChapter.title_hi : ticketChapter.title_en}
                  </h3>
                  <p style={{ margin: "0 0 16px", fontSize: 13, fontWeight: 600, color: "rgba(17, 19, 24, 0.78)" }}>
                    {lang === "hi" ? "हल किए:" : "Solved:"} {ticketChapter.answered_count} •{" "}
                    {lang === "hi" ? "दोहराएँ:" : "Retry:"} {ticketChapter.retry_count}
                  </p>

                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
                    <div>
                      <div style={{ fontSize: 26, fontWeight: 900, color: "#111318", lineHeight: 1 }}>
                        {dashboard?.summary.daysLeft ?? 61}{" "}
                        <span style={{ fontSize: 13, fontWeight: 700 }}>
                          {lang === "hi" ? "दिन शेष" : "days left"}
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => navigateWithTransition(() => setActiveChapterId(ticketChapter.id))}
                      className="btn-dark-pill"
                    >
                      <span>{t.practiceNow}</span>
                      <ArrowUpRight size={16} />
                    </button>
                  </div>
                </section>
              ) : null}

              {/* 7. Weak Chapters Card (Reference Right Screen Bottom Card Style) */}
              <section className="glass-card animate-enter" aria-labelledby="weak-chapters-title">
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
                  <span
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 6,
                      fontSize: 11,
                      fontWeight: 700,
                      padding: "4px 10px",
                      borderRadius: 999,
                      background: "rgba(255,255,255,0.06)",
                      color: "#f8fafc",
                    }}
                  >
                    <span style={{ width: 7, height: 7, borderRadius: "50%", background: "#ff5a1f" }} />
                    {t.weakChapters}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      navigateWithTransition(() => {
                        setActiveChapterId(null);
                        setActiveTab("subjects");
                      })
                    }
                    className="icon-circle-btn"
                    style={{ width: 34, height: 34 }}
                    aria-label="Open all chapters"
                  >
                    <ArrowUpRight size={15} />
                  </button>
                </div>

                {dashboard && dashboard.weakChapters.length > 0 ? (
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    {dashboard.weakChapters.map((wc) => (
                      <button
                        key={wc.id}
                        type="button"
                        onClick={() => navigateWithTransition(() => setActiveChapterId(wc.id))}
                        className="btn-secondary"
                        style={{
                          justifyContent: "space-between",
                          width: "100%",
                          borderRadius: 16,
                          textAlign: "left",
                        }}
                      >
                        <span style={{ fontSize: 13 }}>
                          {lang === "hi" ? wc.title_hi : wc.title_en}
                        </span>
                        <span style={{ fontSize: 12, color: "#fda4af" }}>
                          {wc.retry_count} {lang === "hi" ? "गलत" : "wrong"}
                        </span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <p style={{ margin: 0, fontSize: 13, color: "var(--text-muted)" }}>
                    {t.noWeakChapters}
                  </p>
                )}
              </section>
            </>
          )}
        </main>

        {/* Reference-style Floating Pill Bottom Navigation Dock */}
        <div className="bottom-dock-wrap">
          <nav className="bottom-dock" aria-label="Primary">
            {[
              { id: "home" as const, icon: Home, label: t.navHome },
              { id: "subjects" as const, icon: BookOpen, label: t.navSubjects },
              { id: "papers" as const, icon: FileText, label: t.navPapers },
              { id: "calendar" as const, icon: Calendar, label: t.navCalendar },
              { id: "doubt" as const, icon: Sparkles, label: t.navDoubt },
              { id: "profile" as const, icon: User, label: lang === "hi" ? "प्रोफ़ाइल" : "Profile" },
            ].map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id && !activeChapterId;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-label={item.label}
                  className={`dock-item ${isActive ? "active" : ""}`}
                  onClick={() =>
                    navigateWithTransition(() => {
                      setActiveChapterId(null);
                      setActiveTab(item.id);
                    })
                  }
                >
                  <Icon size={19} />
                  {isActive ? <span>{item.label}</span> : null}
                </button>
              );
            })}
          </nav>
        </div>
      </div>

      {/* Account & Wallpaper Dialog */}
      <dialog ref={settingsDialogRef} className="app-dialog" aria-labelledby="settings-title">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
          <h2 id="settings-title" style={{ margin: 0, fontSize: 18 }}>
            {lang === "hi" ? "खाता सेटिंग्स" : "Account Settings"}
          </h2>
          <button
            type="button"
            onClick={() => settingsDialogRef.current?.close()}
            className="btn-ghost"
            style={{ minHeight: 40, padding: 8 }}
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        <div style={{ fontSize: 13, color: "var(--text-secondary)", marginBottom: 14 }}>
          <div>
            <strong>{user.name}</strong> ({user.role})
          </div>
          <div style={{ color: "var(--text-muted)" }}>{user.email}</div>
        </div>

        <div style={{ marginBottom: 16 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, fontWeight: 600, marginBottom: 8 }}>
            <ImageIcon size={15} />
            <span>{t.wallpaperLabel}</span>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 }}>
            {WALLPAPER_IDS.map((num) => (
              <button
                key={num}
                type="button"
                onClick={() => updateWallpaper(num)}
                className={wallpaperChoice === num ? "btn-primary" : "btn-secondary"}
                style={{
                  minHeight: 54,
                  padding: "4px 6px",
                  fontSize: 12,
                  borderRadius: 14,
                  justifyContent: "flex-start",
                }}
              >
                <img
                  src={`/wallpapers/jauhar-bg-${num}.webp`}
                  alt={`Wallpaper ${num}`}
                  style={{
                    width: 30,
                    height: 36,
                    objectFit: "cover",
                    objectPosition: WALLPAPER_FOCUS[num]?.thumbPos || "50% 50%",
                    borderRadius: 8,
                    flexShrink: 0,
                  }}
                />
                <span>#{num}</span>
              </button>
            ))}
          </div>
        </div>

        {user.role === "admin" ? (
          <Link
            href="/admin"
            onClick={() => settingsDialogRef.current?.close()}
            className="btn-primary"
            style={{ width: "100%", marginBottom: 10, textDecoration: "none" }}
          >
            <ShieldCheck size={16} />
            <span>{lang === "hi" ? "एडमिन डैशबोर्ड खोलें" : "Open Admin Dashboard"}</span>
          </Link>
        ) : null}

        <button
          type="button"
          onClick={handleLogout}
          className="btn-secondary"
          style={{ width: "100%", borderColor: "rgba(244, 63, 94, 0.4)", color: "#fda4af" }}
        >
          <LogOut size={16} />
          <span>{t.logout}</span>
        </button>
      </dialog>
    </>
  );
}
