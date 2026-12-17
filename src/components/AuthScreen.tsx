"use client";

import { useEffect, useState } from "react";
import { Eye, EyeOff, ShieldCheck, Sparkles } from "lucide-react";
import { Lang, UI_TEXT } from "@/lib/i18n";
import { InstallAppButton } from "./InstallAppButton";
import {
  checkGoogleRedirectResult,
  getExistingFirebaseIdToken,
  startGooglePopupSignIn,
  startGoogleRedirectSignIn,
} from "@/lib/firebase";

interface AuthScreenProps {
  lang: Lang;
  onToggleLang: () => void;
  googleEnabled: boolean;
  onAuthenticated: () => void;
  initialError?: string | null;
}

export function AuthScreen({
  lang,
  onToggleLang,
  onAuthenticated,
  initialError,
}: AuthScreenProps) {
  const t = UI_TEXT[lang];
  const [mode, setMode] = useState<"login" | "register">("register");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [secondLang, setSecondLang] = useState<"sanskrit" | "urdu">("sanskrit");
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [error, setError] = useState<string | null>(initialError || null);

  async function exchangeFirebaseToken(idToken: string) {
    const res = await fetch("/api/auth/firebase", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        idToken,
        preferred_lang: lang,
        second_language: secondLang,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || "Google Sign-In verification failed.");
    }
    onAuthenticated();
  }

  // Handle return from Firebase Auth redirect OR restore persisted device sign-in without re-prompting
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const redirectToken = await checkGoogleRedirectResult();
        const idToken = redirectToken || (await getExistingFirebaseIdToken());
        if (idToken && !cancelled) {
          setGoogleBusy(true);
          await exchangeFirebaseToken(idToken);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Google Sign-In failed.");
        }
      } finally {
        if (!cancelled) setGoogleBusy(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleGoogleRedirect() {
    setError(null);
    setGoogleBusy(true);
    try {
      await startGoogleRedirectSignIn();
    } catch (err) {
      setGoogleBusy(false);
      setError(err instanceof Error ? err.message : "Could not redirect to Google Sign-In.");
    }
  }

  async function handleGooglePopup() {
    setError(null);
    setGoogleBusy(true);
    try {
      const idToken = await startGooglePopupSignIn();
      await exchangeFirebaseToken(idToken);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Google popup sign-in failed.");
    } finally {
      setGoogleBusy(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const endpoint = mode === "register" ? "/api/auth/register" : "/api/auth/login";
      const payload =
        mode === "register"
          ? { name, email, password, preferred_lang: lang, second_language: secondLang }
          : { email, password };
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Authentication failed");
        setLoading(false);
        return;
      }
      onAuthenticated();
    } catch {
      setError("Network error. Please try again.");
      setLoading(false);
    }
  }

  return (
    <div className="app-shell" style={{ paddingBottom: 32 }}>
      <header className="app-header">
        <div>
          <div style={{ fontSize: 15, fontWeight: 800, color: "#f8fafc" }}>{t.appTitle}</div>
          <div style={{ fontSize: 11, color: "#94a3b8" }}>{t.appSubtitle}</div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <InstallAppButton lang={lang} />
          <button
            type="button"
            onClick={onToggleLang}
            className="icon-circle-btn"
            style={{ width: "auto", padding: "0 12px", fontSize: 12, fontWeight: 800 }}
            aria-label="Toggle Hindi or English"
          >
            {lang === "en" ? "हिं" : "EN"}
          </button>
        </div>
      </header>

      <main className="main-content" style={{ justifyContent: "center" }}>
        <section className="glass-card animate-enter" aria-labelledby="auth-heading">
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              padding: "4px 10px",
              borderRadius: 999,
              background: "var(--accent-amber-soft)",
              color: "#fcd34d",
              fontSize: 12,
              fontWeight: 600,
              marginBottom: 10,
            }}
          >
            <Sparkles size={14} aria-hidden="true" />
            <span>BSEB Matric 2027 • Class 10</span>
          </div>

          <h1 id="auth-heading" style={{ margin: "0 0 6px", fontSize: 22, fontWeight: 800 }}>
            {mode === "register" ? t.registerTitle : t.loginTitle}
          </h1>
          <p style={{ margin: "0 0 18px", fontSize: 14, color: "var(--text-secondary)" }}>
            {t.loginSub}
          </p>

          {error ? (
            <div
              role="alert"
              style={{
                padding: "10px 12px",
                borderRadius: 10,
                background: "var(--accent-rose-soft)",
                border: "1px solid rgba(244, 63, 94, 0.4)",
                color: "#fecdd3",
                fontSize: 13,
                marginBottom: 14,
              }}
            >
              {error}
            </div>
          ) : null}

          <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {mode === "register" ? (
              <div className="field-group">
                <label htmlFor="auth-name" className="field-label">
                  {t.nameLabel}
                </label>
                <input
                  id="auth-name"
                  name="name"
                  type="text"
                  required
                  minLength={2}
                  maxLength={80}
                  autoComplete="name"
                  placeholder={t.namePlaceholder}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="field-input"
                />
              </div>
            ) : null}

            <div className="field-group">
              <label htmlFor="auth-email" className="field-label">
                {t.emailLabel}
              </label>
              <input
                id="auth-email"
                name="email"
                type="email"
                required
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                placeholder="jauhar@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="field-input"
              />
            </div>

            <div className="field-group">
              <label htmlFor="auth-password" className="field-label">
                {t.passwordLabel}
              </label>
              <div style={{ position: "relative", display: "flex", alignItems: "center" }}>
                <input
                  id="auth-password"
                  name="password"
                  type={showPass ? "text" : "password"}
                  required
                  minLength={6}
                  autoComplete={mode === "register" ? "new-password" : "current-password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="field-input"
                  style={{ paddingRight: 50 }}
                />
                <button
                  type="button"
                  onClick={() => setShowPass((v) => !v)}
                  aria-pressed={showPass}
                  aria-label={showPass ? "Hide password" : "Show password"}
                  style={{
                    position: "absolute",
                    right: 4,
                    minWidth: 44,
                    minHeight: 44,
                    border: 0,
                    background: "transparent",
                    color: "#94a3b8",
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  {showPass ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>

            {mode === "register" ? (
              <div className="field-group">
                <span className="field-label">{t.secondLangLabel}</span>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                  <button
                    type="button"
                    onClick={() => setSecondLang("sanskrit")}
                    className={secondLang === "sanskrit" ? "btn-primary" : "btn-secondary"}
                    style={{ fontSize: 14 }}
                  >
                    {lang === "hi" ? "संस्कृत (Sanskrit)" : "Sanskrit (संस्कृत)"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSecondLang("urdu")}
                    className={secondLang === "urdu" ? "btn-primary" : "btn-secondary"}
                    style={{ fontSize: 14 }}
                  >
                    {lang === "hi" ? "उर्दू (Urdu)" : "Urdu (उर्दू)"}
                  </button>
                </div>
              </div>
            ) : null}

            <button type="submit" disabled={loading || googleBusy} className="btn-primary" style={{ marginTop: 4 }}>
              {loading ? "..." : mode === "register" ? t.signUpBtn : t.signInBtn}
            </button>
          </form>

          <div style={{ margin: "14px 0", display: "flex", alignItems: "center", gap: 10 }}>
            <div style={{ flex: 1, height: 1, background: "var(--border-subtle)" }} />
            <span style={{ fontSize: 12, color: "var(--text-muted)" }}>OR</span>
            <div style={{ flex: 1, height: 1, background: "var(--border-subtle)" }} />
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <button
              type="button"
              disabled={googleBusy || loading}
              onClick={handleGoogleRedirect}
              className="btn-secondary"
              style={{
                width: "100%",
                background: "#f8fafc",
                color: "#0f172a",
                borderColor: "#e2e8f0",
              }}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
                />
              </svg>
              <span>
                {googleBusy
                  ? lang === "hi"
                    ? "Firebase Google से जुड़ रहे हैं..."
                    : "Redirecting to Firebase..."
                  : t.googleBtn}
              </span>
            </button>

            <button
              type="button"
              disabled={googleBusy || loading}
              onClick={handleGooglePopup}
              className="btn-ghost"
              style={{
                minHeight: 36,
                padding: "4px 10px",
                fontSize: 12,
                borderColor: "transparent",
                color: "var(--text-muted)",
              }}
            >
              {lang === "hi" ? "या Google पॉपअप से लॉग इन करें" : "Or use Google popup if redirect is blocked"}
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setMode((m) => (m === "register" ? "login" : "register"));
              setError(null);
            }}
            className="btn-ghost"
            style={{ width: "100%", marginTop: 10, borderColor: "transparent", color: "#fcd34d" }}
          >
            {mode === "register" ? t.switchToLogin : t.switchToRegister}
          </button>

          <div
            style={{
              marginTop: 10,
              display: "flex",
              alignItems: "center",
              gap: 8,
              fontSize: 12,
              color: "#94a3b8",
            }}
          >
            <ShieldCheck size={16} color="#10b981" style={{ flexShrink: 0 }} aria-hidden="true" />
            <span>{t.privacyNote}</span>
          </div>
        </section>
      </main>
    </div>
  );
}
