"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, Lock, ShieldCheck } from "lucide-react";
import { WallpaperLayer } from "./WallpaperLayer";
import { AdminView } from "./AdminView";
import { ChapterItem, SubjectItem } from "./SubjectsView";
import { Lang } from "@/lib/i18n";

export function AdminPortal({
  initialUnlocked,
  loggedIn,
  lang,
  subjects,
  chapters,
}: {
  initialUnlocked: boolean;
  loggedIn: boolean;
  lang: Lang;
  subjects: SubjectItem[];
  chapters: ChapterItem[];
}) {
  const [isLoggedIn, setIsLoggedIn] = useState(loggedIn);
  const [unlocked, setUnlocked] = useState(initialUnlocked);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleAdminLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Invalid admin credentials.");
      } else {
        setIsLoggedIn(true);
        setUnlocked(true);
        setPassword("");
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleUnlock(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await fetch("/api/admin/unlock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Access denied.");
      } else {
        setUnlocked(true);
        setPassword("");
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleLock() {
    await fetch("/api/admin/unlock", { method: "DELETE" });
    setUnlocked(false);
  }

  return (
    <>
      <WallpaperLayer choice={1} />
      <div className="app-shell" style={{ paddingBottom: 32 }}>
        <header className="app-header">
          <Link href="/" className="btn-ghost" style={{ minHeight: 38, padding: "6px 12px", textDecoration: "none", fontSize: 13 }}>
            <ArrowLeft size={16} /> Back to App
          </Link>
          {unlocked ? (
            <button type="button" onClick={handleLock} className="btn-secondary" style={{ minHeight: 38, padding: "6px 12px", fontSize: 12 }}>
              <Lock size={14} /> Lock Admin
            </button>
          ) : null}
        </header>

        <main className="main-content">
          {!isLoggedIn ? (
            <section className="glass-card animate-enter" style={{ padding: 20 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
                <ShieldCheck size={20} color="#ff5a1f" />
                <h1 style={{ margin: 0, fontSize: 20, fontWeight: 800 }}>Admin Login</h1>
              </div>
              <p style={{ margin: "0 0 16px", fontSize: 13, color: "var(--text-secondary)" }}>
                Sign in with your administrator email and password to manage users, notifications, MCQs, and PDFs.
              </p>

              {error ? (
                <div
                  role="alert"
                  style={{
                    padding: "10px 12px",
                    borderRadius: 12,
                    background: "var(--accent-rose-soft)",
                    border: "1px solid rgba(251, 113, 133, 0.4)",
                    color: "#fecdd3",
                    fontSize: 13,
                    marginBottom: 12,
                  }}
                >
                  {error}
                </div>
              ) : null}

              <form onSubmit={handleAdminLogin} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                <div className="field-group">
                  <label htmlFor="admin-login-email" className="field-label">Admin Email</label>
                  <input
                    id="admin-login-email"
                    type="email"
                    required
                    autoComplete="username"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="field-input"
                    placeholder="admin@example.com"
                  />
                </div>
                <div className="field-group">
                  <label htmlFor="admin-login-pw" className="field-label">Admin Password</label>
                  <input
                    id="admin-login-pw"
                    type="password"
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="field-input"
                  />
                </div>
                <button type="submit" disabled={busy || !email || !password} className="btn-primary">
                  <Lock size={16} /> Sign In as Admin
                </button>
              </form>
            </section>
          ) : !unlocked ? (
            <section className="glass-card animate-enter" style={{ padding: 20 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
                <ShieldCheck size={20} color="#ff5a1f" />
                <h1 style={{ margin: 0, fontSize: 20, fontWeight: 800 }}>Admin Unlock</h1>
              </div>
              <p style={{ margin: "0 0 16px", fontSize: 13, color: "var(--text-secondary)" }}>
                Enter the admin password to access user analytics, notifications, MCQs, and PYQ PDFs.
              </p>

              {error ? (
                <div
                  role="alert"
                  style={{
                    padding: "10px 12px",
                    borderRadius: 12,
                    background: "var(--accent-rose-soft)",
                    border: "1px solid rgba(251, 113, 133, 0.4)",
                    color: "#fecdd3",
                    fontSize: 13,
                    marginBottom: 12,
                  }}
                >
                  {error}
                </div>
              ) : null}

              <form onSubmit={handleUnlock} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                <div className="field-group">
                  <label htmlFor="admin-pw" className="field-label">Admin Password</label>
                  <input
                    id="admin-pw"
                    type="password"
                    required
                    autoComplete="off"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="field-input"
                  />
                </div>
                <button type="submit" disabled={busy || !password} className="btn-primary">
                  <Lock size={16} /> Unlock Admin
                </button>
              </form>
            </section>
          ) : (
            <AdminView
              lang={lang}
              subjects={subjects}
              chapters={chapters}
              onDataChanged={() => {}}
            />
          )}
        </main>
      </div>
    </>
  );
}
