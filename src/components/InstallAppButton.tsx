"use client";

import { useEffect, useRef, useState } from "react";
import { Download, CheckCircle2, X } from "lucide-react";
import { Lang, UI_TEXT } from "@/lib/i18n";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export function InstallAppButton({ lang }: { lang: Lang }) {
  const t = UI_TEXT[lang];
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    let refreshing = false;
    const onControllerChange = () => {
      if (refreshing) return;
      refreshing = true;
      window.location.reload();
    };

    if ("serviceWorker" in navigator) {
      const hadController = Boolean(navigator.serviceWorker.controller);
      navigator.serviceWorker
        .register("/sw.js", { updateViaCache: "none" })
        .then((reg) => {
          reg.addEventListener("updatefound", () => {
            const newWorker = reg.installing;
            if (!newWorker) return;
            newWorker.addEventListener("statechange", () => {
              if (newWorker.state === "installed" && navigator.serviceWorker.controller && hadController) {
                newWorker.postMessage({ type: "SKIP_WAITING" });
              }
            });
          });
        })
        .catch(() => {});

      // Reload ONLY when an updated Service Worker replaces an existing controller
      if (hadController) {
        navigator.serviceWorker.addEventListener("controllerchange", onControllerChange);
      }
    }
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(standalone);

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onAppInstalled);
    return () => {
      if ("serviceWorker" in navigator) {
        navigator.serviceWorker.removeEventListener("controllerchange", onControllerChange);
      }
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onAppInstalled);
    };
  }, []);

  if (isInstalled) {
    return (
      <span
        style={{
          display: "inline-flex",
          alignItems: "center",
          gap: 4,
          fontSize: 11,
          color: "#10b981",
          background: "rgba(16, 185, 129, 0.14)",
          padding: "5px 9px",
          borderRadius: 999,
          fontWeight: 600,
        }}
      >
        <CheckCircle2 size={13} aria-hidden="true" />
        {t.installedBadge}
      </span>
    );
  }

  async function handleClick() {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const res = await deferredPrompt.userChoice;
      if (res.outcome === "accepted") {
        setIsInstalled(true);
      }
      setDeferredPrompt(null);
      return;
    }
    dialogRef.current?.showModal();
  }

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className="btn-secondary"
        aria-label={t.installApp}
        style={{
          minHeight: 38,
          padding: "6px 10px",
          fontSize: 12,
          borderRadius: 999,
          borderColor: "rgba(255, 90, 31, 0.55)",
          background: "rgba(255, 90, 31, 0.16)",
          color: "#fed7aa",
          flexShrink: 0,
        }}
      >
        <Download size={14} aria-hidden="true" />
        <span className="install-text-full">{t.installApp}</span>
        <span className="install-text-short">{lang === "hi" ? "ऐप" : "App"}</span>
      </button>

      <dialog ref={dialogRef} className="app-dialog" aria-labelledby="install-help-title">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
          <h2 id="install-help-title" style={{ margin: 0, fontSize: 18 }}>
            {lang === "hi" ? "होम स्क्रीन पर जोड़ें" : "Add to Home Screen"}
          </h2>
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            aria-label="Close"
            className="btn-ghost"
            style={{ minHeight: 40, padding: 8 }}
          >
            <X size={18} />
          </button>
        </div>
        <p style={{ margin: "0 0 10px", color: "#cbd5e1", fontSize: 14, lineHeight: 1.55 }}>
          {lang === "hi"
            ? "Android (Chrome): ब्राउज़र मेन्यू (⋮) खोलें और 'Add to Home screen' या 'Install app' चुनें।"
            : "Android (Chrome): Tap the browser menu (⋮) and choose 'Install app' or 'Add to Home screen'."}
        </p>
        <p style={{ margin: 0, color: "#cbd5e1", fontSize: 14, lineHeight: 1.55 }}>
          {lang === "hi"
            ? "iPhone (Safari): नीचे Share बटन दबाएँ और 'Add to Home Screen' चुनें।"
            : "iPhone (Safari): Tap Share and select 'Add to Home Screen'."}
        </p>
      </dialog>
    </>
  );
}
