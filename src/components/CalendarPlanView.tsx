"use client";

import { useEffect, useState } from "react";
import {
  Bell,
  BellOff,
  Calendar,
  CheckCircle2,
  Clock,
  PauseCircle,
  PlayCircle,
  RotateCcw,
  Save,
  AlertCircle,
  Send,
} from "lucide-react";
import { Lang } from "@/lib/i18n";

interface ExamSlot {
  id: string;
  subject_id: string;
  subject_label_en: string;
  subject_label_hi: string;
  exam_date: string;
  shift: "First Shift" | "Second Shift";
  start_time: string;
  end_time: string;
  official_date: string | null;
  matches_official_date: boolean;
  notes: string;
}

interface PlanChapter {
  id: string;
  subject_id: string;
  chapter_number: number;
  title_en: string;
  title_hi: string;
  subject_name_en: string;
  subject_name_hi: string;
  retry_count: number;
}

interface ReminderSettings {
  enabled: number;
  paused_until: string | null;
  start_hour: number;
  end_hour: number;
  interval_minutes: number;
  timezone: string;
}

function urlBase64ToUint8Array(base64String: string) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function CalendarPlanView({
  lang,
  studentName,
  onSelectChapter,
}: {
  lang: Lang;
  studentName: string;
  onSelectChapter: (chapterId: string) => void;
}) {
  const [schedule, setSchedule] = useState<ExamSlot[]>([]);
  const [todaysPlan, setTodaysPlan] = useState<PlanChapter[]>([]);
  const [unfinishedTotal, setUnfinishedTotal] = useState(0);
  const [dailyTarget, setDailyTarget] = useState(1);
  const [daysLeft, setDaysLeft] = useState(0);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDate, setEditDate] = useState("");
  const [editShift, setEditShift] = useState<"First Shift" | "Second Shift">("First Shift");

  // Push reminder state
  const [pushSettings, setPushSettings] = useState<ReminderSettings | null>(null);
  const [subCount, setSubCount] = useState(0);
  const [vapidKey, setVapidKey] = useState<string | null>(null);
  const [vapidReady, setVapidReady] = useState<boolean>(false);
  const [notifPerm, setNotifPerm] = useState<string>("default");
  const [pushStatusMsg, setPushStatusMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function loadAll() {
    if (typeof window !== "undefined") {
      try {
        const cached = window.sessionStorage.getItem("jauhar_cal_push_v1");
        if (cached) {
          const parsed = JSON.parse(cached);
          if (parsed.cal) {
            setSchedule(parsed.cal.schedule || []);
            setTodaysPlan(parsed.cal.todaysPlan || []);
            setUnfinishedTotal(parsed.cal.unfinishedTotal || 0);
            setDailyTarget(parsed.cal.dailyTargetCount || 1);
            setDaysLeft(parsed.cal.daysLeft || 0);
          }
          if (parsed.p) {
            setPushSettings(parsed.p.settings);
            setSubCount(parsed.p.subscriptionCount || 0);
            setVapidKey(parsed.p.vapidPublicKey || null);
            setVapidReady(Boolean(parsed.p.vapidConfigured));
          }
        }
      } catch {
        // ignore cache error
      }
    }
    const [calRes, pushRes] = await Promise.all([fetch("/api/calendar"), fetch("/api/push")]);
    let calJson = null;
    let pJson = null;
    if (calRes.ok) {
      calJson = await calRes.json();
      setSchedule(calJson.schedule || []);
      setTodaysPlan(calJson.todaysPlan || []);
      setUnfinishedTotal(calJson.unfinishedTotal || 0);
      setDailyTarget(calJson.dailyTargetCount || 1);
      setDaysLeft(calJson.daysLeft || 0);
    }
    if (pushRes.ok) {
      pJson = await pushRes.json();
      setPushSettings(pJson.settings);
      setSubCount(pJson.subscriptionCount || 0);
      setVapidKey(pJson.vapidPublicKey || null);
      setVapidReady(Boolean(pJson.vapidConfigured));
    }
    if (typeof window !== "undefined" && (calJson || pJson)) {
      try {
        window.sessionStorage.setItem("jauhar_cal_push_v1", JSON.stringify({ cal: calJson, p: pJson }));
      } catch {
        // ignore quota
      }
    }
    if (typeof window !== "undefined" && "Notification" in window) {
      setNotifPerm(Notification.permission);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  async function saveExamEdit(slot: ExamSlot) {
    setBusy(true);
    try {
      const res = await fetch("/api/calendar", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: slot.id,
          exam_date: editDate,
          shift: editShift,
          notes: slot.notes,
        }),
      });
      if (res.ok) {
        setEditingId(null);
        await loadAll();
      }
    } finally {
      setBusy(false);
    }
  }

  async function resetOfficialDates() {
    setBusy(true);
    try {
      await fetch("/api/calendar", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "reset_official" }),
      });
      await loadAll();
    } finally {
      setBusy(false);
    }
  }

  async function subscribeWebPush() {
    setPushStatusMsg(null);
    if (!("Notification" in window) || !("serviceWorker" in navigator) || !("PushManager" in window)) {
      setPushStatusMsg("Web Push is not supported in this browser. On iPhone, add the app to Home Screen first (iOS 16.4+), or use Chrome on Android.");
      return;
    }
    if (!vapidKey || !vapidReady) {
      setPushStatusMsg("Server VAPID keys are not set yet. Add NEXT_PUBLIC_VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY in Vercel Environment Variables.");
      return;
    }
    setBusy(true);
    try {
      const perm = await Notification.requestPermission();
      setNotifPerm(perm);
      if (perm !== "granted") {
        setPushStatusMsg("Notification permission was denied. Allow notifications in browser/site settings.");
        return;
      }
      const reg = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
      // Reuse existing subscription if keys match, otherwise resubscribe cleanly
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(vapidKey),
        });
      }
      const res = await fetch("/api/push", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subscription: sub.toJSON() }),
      });
      if (res.ok) {
        setPushStatusMsg("Phone push notifications enabled! Sending a test reminder now...");
        await loadAll();
        // Immediately test delivery so user sees the notification on their phone right away
        const testRes = await fetch("/api/push", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "send_test", subscription: sub.toJSON() }),
        });
        const testData = await testRes.json();
        if (testRes.ok) {
          setPushStatusMsg(`Push active! Study reminder delivered to ${testData.sent} device(s).`);
        } else {
          setPushStatusMsg(testData.error || "Subscribed, but test delivery failed.");
        }
      }
    } catch (err) {
      setPushStatusMsg(err instanceof Error ? err.message : "Failed to subscribe to Web Push.");
    } finally {
      setBusy(false);
    }
  }

  async function sendTestPush() {
    setBusy(true);
    setPushStatusMsg(null);
    try {
      let currentSubJson: PushSubscriptionJSON | undefined;
      if ("serviceWorker" in navigator) {
        const reg = await navigator.serviceWorker.ready;
        const existingSub = await reg.pushManager.getSubscription();
        if (existingSub) currentSubJson = existingSub.toJSON();
      }
      const res = await fetch("/api/push", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "send_test", subscription: currentSubJson }),
      });
      const data = await res.json();
      if (!res.ok) setPushStatusMsg(data.error);
      else {
        setPushStatusMsg(`Reminder notification sent to your phone (${data.sent} device)!`);
        await loadAll();
      }
    } finally {
      setBusy(false);
    }
  }

  async function updateReminderSettings(patch: Record<string, unknown>) {
    if (!pushSettings) return;
    setBusy(true);
    try {
      const res = await fetch("/api/push", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          enabled: pushSettings.enabled === 1,
          start_hour: pushSettings.start_hour,
          end_hour: pushSettings.end_hour,
          interval_minutes: pushSettings.interval_minutes,
          ...patch,
        }),
      });
      if (res.ok) {
        await loadAll();
      }
    } finally {
      setBusy(false);
    }
  }

  const isPaused =
    pushSettings?.paused_until && new Date(pushSettings.paused_until).getTime() > Date.now();

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }} className="animate-enter">
      {/* Daily Study Plan based on unfinished chapters */}
      <section className="glass-card" style={{ padding: 14 }} aria-labelledby="plan-heading">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <h1 id="plan-heading" style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>
            {lang === "hi" ? "आज की अध्ययन योजना" : "Today's Study Plan"}
          </h1>
          <span
            style={{
              fontSize: 11,
              fontWeight: 700,
              color: "#fcd34d",
              background: "var(--accent-amber-soft)",
              padding: "4px 9px",
              borderRadius: 999,
            }}
          >
            {unfinishedTotal} {lang === "hi" ? "अध्याय शेष" : "chapters left"}
          </span>
        </div>
        <p style={{ margin: "6px 0 12px", fontSize: 12, color: "var(--text-secondary)" }}>
          {lang === "hi"
            ? `${daysLeft} दिनों में सिलेबस पूरा करने के लिए रोज़ कम से कम ${dailyTarget} अध्याय लक्ष्य रखें:`
            : `Target ~${dailyTarget} unfinished chapter(s)/day across ${daysLeft} days before 17 Feb 2027:`}
        </p>

        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {todaysPlan.map((ch) => (
            <button
              key={ch.id}
              type="button"
              onClick={() => onSelectChapter(ch.id)}
              className="btn-secondary"
              style={{
                width: "100%",
                justifyContent: "space-between",
                textAlign: "left",
                padding: "10px 12px",
              }}
            >
              <div>
                <div style={{ fontSize: 11, color: "var(--accent-amber)" }}>
                  {lang === "hi" ? ch.subject_name_hi : ch.subject_name_en} • Ch {ch.chapter_number}
                </div>
                <div style={{ fontSize: 14, fontWeight: 600 }}>
                  {lang === "hi" ? ch.title_hi : ch.title_en}
                </div>
              </div>
              <span style={{ fontSize: 12, color: "#6ee7b7" }}>
                {lang === "hi" ? "शुरू करें →" : "Study →"}
              </span>
            </button>
          ))}
        </div>
      </section>

      {/* Hourly Web Push Reminders (6 AM - 10 PM IST) */}
      <section className="glass-card" style={{ padding: 14 }} aria-labelledby="reminders-heading">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
          <h2 id="reminders-heading" style={{ margin: 0, fontSize: 16, fontWeight: 800, display: "flex", alignItems: "center", gap: 6 }}>
            <Bell size={17} color="#f59e0b" />
            {lang === "hi" ? "घंटे-वार अध्ययन रिमाइंडर" : "Hourly Study Reminders"}
          </h2>
          <span style={{ fontSize: 11, color: subCount > 0 ? "#6ee7b7" : "#94a3b8" }}>
            {subCount > 0 ? `${subCount} device active` : "Not subscribed"}
          </span>
        </div>

        <div
          style={{
            padding: 10,
            borderRadius: 10,
            background: "rgba(15, 23, 42, 0.78)",
            border: "1px solid var(--border-subtle)",
            fontSize: 12,
            color: "#fde68a",
            marginBottom: 10,
          }}
        >
          “Time is running out. Complete your syllabus, {studentName}!”
        </div>

        {pushStatusMsg ? (
          <div
            role="status"
            style={{
              padding: 10,
              borderRadius: 10,
              background: "rgba(56, 189, 248, 0.14)",
              border: "1px solid rgba(56, 189, 248, 0.35)",
              fontSize: 12,
              marginBottom: 10,
            }}
          >
            {pushStatusMsg}
          </div>
        ) : null}

        {!vapidReady ? (
          <div
            role="alert"
            style={{
              padding: 10,
              borderRadius: 10,
              background: "rgba(255, 90, 31, 0.14)",
              border: "1px solid rgba(255, 90, 31, 0.4)",
              fontSize: 12,
              color: "#fed7aa",
              marginBottom: 10,
            }}
          >
            Server VAPID keys are not configured on this host yet. Add{" "}
            <code>NEXT_PUBLIC_VAPID_PUBLIC_KEY</code> and <code>VAPID_PRIVATE_KEY</code> in Vercel Environment Variables.
          </div>
        ) : null}

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 10 }}>
          <button type="button" disabled={busy || !vapidReady} onClick={subscribeWebPush} className="btn-primary" style={{ minHeight: 42, fontSize: 13 }}>
            <Bell size={15} />
            {subCount > 0 ? "Re-sync Push" : "Enable Web Push"}
          </button>
          <button type="button" disabled={busy || !vapidReady} onClick={sendTestPush} className="btn-secondary" style={{ minHeight: 42, fontSize: 13 }}>
            <Send size={15} /> Test Now
          </button>
        </div>

        {pushSettings ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
              <div>
                <label htmlFor="rem-start" className="field-label" style={{ fontSize: 11 }}>Start (IST)</label>
                <select
                  id="rem-start"
                  className="field-select"
                  style={{ minHeight: 40, padding: "6px 8px", fontSize: 13 }}
                  value={pushSettings.start_hour}
                  onChange={(e) => updateReminderSettings({ start_hour: Number(e.target.value) })}
                >
                  {Array.from({ length: 18 }, (_, i) => i + 4).map((h) => (
                    <option key={h} value={h}>{h}:00</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="rem-end" className="field-label" style={{ fontSize: 11 }}>End (IST)</label>
                <select
                  id="rem-end"
                  className="field-select"
                  style={{ minHeight: 40, padding: "6px 8px", fontSize: 13 }}
                  value={pushSettings.end_hour}
                  onChange={(e) => updateReminderSettings({ end_hour: Number(e.target.value) })}
                >
                  {Array.from({ length: 18 }, (_, i) => i + 6).map((h) => (
                    <option key={h} value={h}>{h}:00</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="rem-int" className="field-label" style={{ fontSize: 11 }}>Every</label>
                <select
                  id="rem-int"
                  className="field-select"
                  style={{ minHeight: 40, padding: "6px 8px", fontSize: 13 }}
                  value={pushSettings.interval_minutes}
                  onChange={(e) => updateReminderSettings({ interval_minutes: Number(e.target.value) })}
                >
                  <option value={60}>1 hr</option>
                  <option value={120}>2 hr</option>
                  <option value={180}>3 hr</option>
                </select>
              </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              {isPaused ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => updateReminderSettings({ resume: true, enabled: true })}
                  className="btn-primary"
                  style={{ minHeight: 40, fontSize: 12 }}
                >
                  <PlayCircle size={15} /> Resume Reminders
                </button>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => updateReminderSettings({ pause_hours: 2 })}
                  className="btn-secondary"
                  style={{ minHeight: 40, fontSize: 12 }}
                >
                  <PauseCircle size={15} /> Pause 2 Hours
                </button>
              )}

              <button
                type="button"
                disabled={busy}
                onClick={() => updateReminderSettings({ enabled: pushSettings.enabled === 1 ? 0 : 1 })}
                className="btn-secondary"
                style={{ minHeight: 40, fontSize: 12 }}
              >
                {pushSettings.enabled === 1 ? <BellOff size={15} /> : <Bell size={15} />}
                {pushSettings.enabled === 1 ? "Turn Off" : "Turn On"}
              </button>
            </div>
            <div style={{ fontSize: 11, color: "var(--text-muted)" }}>
              Permission: <strong>{notifPerm}</strong> • Active window: {pushSettings.start_hour}:00 – {pushSettings.end_hour}:00 IST
              {isPaused && pushSettings.paused_until
                ? ` • Paused until ${new Date(pushSettings.paused_until).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`
                : ""}
            </div>
          </div>
        ) : null}
      </section>

      {/* Editable BSEB 2027 Exam Calendar (17-26 Feb 2027) */}
      <section className="glass-card" style={{ padding: 14 }} aria-labelledby="exam-cal-heading">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 8 }}>
          <h2 id="exam-cal-heading" style={{ margin: 0, fontSize: 16, fontWeight: 800, display: "flex", alignItems: "center", gap: 6 }}>
            <Calendar size={17} color="#f59e0b" />
            {lang === "hi" ? "BSEB परीक्षा समय-सारणी (17–26 फर. 2027)" : "BSEB Exam Dates (17–26 Feb 2027)"}
          </h2>
          <button
            type="button"
            disabled={busy}
            onClick={resetOfficialDates}
            className="btn-ghost"
            style={{ minHeight: 34, padding: "4px 8px", fontSize: 11 }}
          >
            <RotateCcw size={13} /> Official
          </button>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {schedule.map((slot) => {
            const isEditing = editingId === slot.id;
            return (
              <div
                key={slot.id}
                style={{
                  padding: 12,
                  borderRadius: 12,
                  background: "rgba(15, 23, 42, 0.8)",
                  border: slot.matches_official_date
                    ? "1px solid rgba(16, 185, 129, 0.35)"
                    : "1px solid rgba(245, 158, 11, 0.45)",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
                  <div>
                    <div style={{ fontSize: 14, fontWeight: 700 }}>
                      {lang === "hi" ? slot.subject_label_hi : slot.subject_label_en}
                    </div>
                    <div style={{ fontSize: 12, color: "var(--text-secondary)", marginTop: 2, display: "flex", alignItems: "center", gap: 6 }}>
                      <Clock size={12} /> {slot.exam_date} • {slot.shift} ({slot.start_time}–{slot.end_time})
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (isEditing) setEditingId(null);
                      else {
                        setEditingId(slot.id);
                        setEditDate(slot.exam_date);
                        setEditShift(slot.shift);
                      }
                    }}
                    className="btn-secondary"
                    style={{ minHeight: 34, padding: "4px 10px", fontSize: 12 }}
                  >
                    {isEditing ? "Cancel" : "Edit"}
                  </button>
                </div>

                <div style={{ marginTop: 6, fontSize: 11, display: "flex", alignItems: "center", gap: 4 }}>
                  {slot.matches_official_date ? (
                    <span style={{ color: "#6ee7b7", display: "inline-flex", alignItems: "center", gap: 4 }}>
                      <CheckCircle2 size={12} /> Matches official BSEB 2027 date sheet
                    </span>
                  ) : (
                    <span style={{ color: "#fcd34d", display: "inline-flex", alignItems: "center", gap: 4 }}>
                      <AlertCircle size={12} /> Edited (Official BSEB date: {slot.official_date})
                    </span>
                  )}
                </div>

                {isEditing ? (
                  <div style={{ marginTop: 10, display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                    <input
                      type="date"
                      className="field-input"
                      style={{ minHeight: 40, padding: "6px 8px", fontSize: 13 }}
                      value={editDate}
                      onChange={(e) => setEditDate(e.target.value)}
                    />
                    <select
                      className="field-select"
                      style={{ minHeight: 40, padding: "6px 8px", fontSize: 13 }}
                      value={editShift}
                      onChange={(e) => setEditShift(e.target.value as "First Shift" | "Second Shift")}
                    >
                      <option value="First Shift">First Shift (9:30)</option>
                      <option value="Second Shift">Second Shift (2:00)</option>
                    </select>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => saveExamEdit(slot)}
                      className="btn-primary"
                      style={{ gridColumn: "1 / -1", minHeight: 40, fontSize: 13 }}
                    >
                      <Save size={15} /> Save Exam Date
                    </button>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
