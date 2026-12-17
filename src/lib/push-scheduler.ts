import { sendNotification, setVapidDetails } from "web-push";
import { getDb } from "./db";
import {
  getUserPushRecord,
  listAllPushRecords,
  PersistentPushUserRecord,
  saveUserPushRecord,
} from "./push-store";

let vapidConfigured = false;

function ensureVapid(): boolean {
  if (vapidConfigured) return true;
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  const priv = process.env.VAPID_PRIVATE_KEY?.trim();
  const subject = (process.env.VAPID_SUBJECT || "mailto:moin26795@gmail.com").trim();
  if (!pub || !priv) return false;
  setVapidDetails(subject, pub, priv);
  vapidConfigured = true;
  return true;
}

async function sendToRecord(
  record: PersistentPushUserRecord,
  payload: { title: string; body: string; url?: string }
): Promise<{ sent: number; failed: number; expiredEndpoints: string[] }> {
  if (!ensureVapid()) {
    throw new Error("VAPID keys are not configured on the server.");
  }

  let sent = 0;
  let failed = 0;
  const expiredEndpoints: string[] = [];

  for (const sub of record.subscriptions) {
    try {
      await sendNotification(
        {
          endpoint: sub.endpoint,
          keys: { p256dh: sub.p256dh, auth: sub.auth },
        },
        JSON.stringify(payload)
      );
      sent++;
    } catch (err: unknown) {
      failed++;
      const statusCode = (err as { statusCode?: number }).statusCode;
      if (statusCode === 404 || statusCode === 410) {
        expiredEndpoints.push(sub.endpoint);
      }
    }
  }

  if (expiredEndpoints.length > 0) {
    const db = getDb();
    for (const ep of expiredEndpoints) {
      db.prepare("DELETE FROM push_subscriptions WHERE endpoint = ?").run(ep);
    }
    record.subscriptions = record.subscriptions.filter(
      (s) => !expiredEndpoints.includes(s.endpoint)
    );
    await saveUserPushRecord(record);
  }

  return { sent, failed, expiredEndpoints };
}

export async function sendPushToUser(
  userId: string,
  payload: { title: string; body: string; url?: string }
): Promise<{ sent: number; failed: number }> {
  const record = await getUserPushRecord(userId);
  if (!record || record.subscriptions.length === 0) {
    return { sent: 0, failed: 0 };
  }
  const res = await sendToRecord(record, payload);
  return { sent: res.sent, failed: res.failed };
}

function getZonedParts(date: Date, timeZone: string) {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const parts = Object.fromEntries(fmt.formatToParts(date).map((p) => [p.type, p.value]));
  return {
    dateStr: `${parts.year}-${parts.month}-${parts.day}`,
    hour: Number(parts.hour) % 24,
    minute: Number(parts.minute),
  };
}

export async function runReminderCycle(now = new Date()): Promise<{
  checked: number;
  dispatched: number;
}> {
  if (!ensureVapid()) return { checked: 0, dispatched: 0 };

  const records = await listAllPushRecords();
  const db = getDb();
  let dispatched = 0;

  for (const rec of records) {
    if (rec.subscriptions.length === 0 || rec.settings.enabled !== 1) {
      continue;
    }
    if (
      rec.settings.paused_until &&
      new Date(rec.settings.paused_until).getTime() > now.getTime()
    ) {
      continue;
    }

    const tz = rec.settings.timezone || "Asia/Kolkata";
    const { dateStr, hour, minute } = getZonedParts(now, tz);

    if (hour < rec.settings.start_hour || hour > rec.settings.end_hour) {
      continue;
    }

    const interval = Math.max(15, rec.settings.interval_minutes || 60);
    const minutesSinceStart = (hour - rec.settings.start_hour) * 60 + minute;
    const slotIndex = Math.floor(minutesSinceStart / interval);
    const slotKey = `${dateStr}-slot-${slotIndex}`;

    if (rec.settings.last_sent_slot === slotKey) {
      continue;
    }

    const result = await sendToRecord(rec, {
      title: "Jauhar Exam Preparation",
      body: `Time is running out. Complete your syllabus, ${rec.userName}!`,
      url: "/",
    });

    if (result.sent > 0) {
      rec.settings.last_sent_slot = slotKey;
      await saveUserPushRecord(rec);
      db.prepare("UPDATE reminder_settings SET last_sent_slot = ? WHERE user_id = ?").run(
        slotKey,
        rec.userId
      );
      dispatched += result.sent;
    }
  }

  return { checked: records.length, dispatched };
}

declare global {
  // eslint-disable-next-line no-var
  var __jauharSchedulerStarted: boolean | undefined;
}

export function ensureInProcessScheduler(): void {
  if (globalThis.__jauharSchedulerStarted) return;
  if (!process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || !process.env.VAPID_PRIVATE_KEY) return;
  globalThis.__jauharSchedulerStarted = true;

  setInterval(() => {
    runReminderCycle().catch((err) => console.error("Scheduler error:", err));
  }, 60 * 1000);
}
