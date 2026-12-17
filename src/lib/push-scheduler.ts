import { sendNotification, setVapidDetails } from "web-push";
import { getDb } from "./db";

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

export async function sendPushToUser(
  userId: string,
  payload: { title: string; body: string; url?: string }
): Promise<{ sent: number; failed: number }> {
  if (!ensureVapid()) {
    throw new Error("VAPID keys are not configured on the server.");
  }

  const db = getDb();
  const subs = db
    .prepare("SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = ?")
    .all(userId) as Array<{ id: string; endpoint: string; p256dh: string; auth: string }>;

  let sent = 0;
  let failed = 0;

  for (const sub of subs) {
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
        db.prepare("DELETE FROM push_subscriptions WHERE id = ?").run(sub.id);
      }
    }
  }

  return { sent, failed };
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

  const db = getDb();
  const users = db
    .prepare(
      `SELECT u.id, u.name, rs.enabled, rs.paused_until, rs.start_hour, rs.end_hour,
              rs.interval_minutes, rs.timezone, rs.last_sent_slot
       FROM reminder_settings rs
       JOIN users u ON u.id = rs.user_id
       WHERE rs.enabled = 1
         AND EXISTS (SELECT 1 FROM push_subscriptions ps WHERE ps.user_id = u.id)`
    )
    .all() as Array<{
    id: string;
    name: string;
    enabled: number;
    paused_until: string | null;
    start_hour: number;
    end_hour: number;
    interval_minutes: number;
    timezone: string;
    last_sent_slot: string | null;
  }>;

  let dispatched = 0;

  for (const row of users) {
    if (row.paused_until && new Date(row.paused_until).getTime() > now.getTime()) {
      continue;
    }

    const tz = row.timezone || "Asia/Kolkata";
    const { dateStr, hour, minute } = getZonedParts(now, tz);

    if (hour < row.start_hour || hour > row.end_hour) {
      continue;
    }

    const interval = Math.max(15, row.interval_minutes || 60);
    const minutesSinceStart = (hour - row.start_hour) * 60 + minute;
    const slotIndex = Math.floor(minutesSinceStart / interval);
    const slotKey = `${dateStr}-slot-${slotIndex}`;

    if (row.last_sent_slot === slotKey) {
      continue;
    }

    const result = await sendPushToUser(row.id, {
      title: "Jauhar Exam Preparation",
      body: `Time is running out. Complete your syllabus, ${row.name}!`,
      url: "/",
    });

    if (result.sent > 0) {
      db.prepare("UPDATE reminder_settings SET last_sent_slot = ? WHERE user_id = ?").run(
        slotKey,
        row.id
      );
      dispatched += result.sent;
    }
  }

  return { checked: users.length, dispatched };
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
