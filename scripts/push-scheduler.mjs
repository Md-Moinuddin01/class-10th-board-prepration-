import fs from "node:fs";
import path from "node:path";
import webpush from "web-push";
import { DatabaseSync } from "node:sqlite";

// Load .env.local manually for standalone node scheduler process
const envPath = path.join(process.cwd(), ".env.local");
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !process.env[m[1]]) {
      process.env[m[1]] = m[2].trim();
    }
  }
}

const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
const priv = process.env.VAPID_PRIVATE_KEY;
if (!pub || !priv) {
  console.error("Missing VAPID keys in .env.local. Exiting scheduler.");
  process.exit(1);
}

webpush.setVapidDetails(process.env.VAPID_SUBJECT || "mailto:admin@jauharexam.local", pub, priv);
const db = new DatabaseSync(path.join(process.cwd(), "data", "jauhar.db"));

function getZonedParts(date, timeZone) {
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

async function tick() {
  const now = new Date();
  const rows = db
    .prepare(
      `SELECT u.id, u.name, rs.paused_until, rs.start_hour, rs.end_hour, rs.interval_minutes, rs.timezone, rs.last_sent_slot
       FROM reminder_settings rs
       JOIN users u ON u.id = rs.user_id
       WHERE rs.enabled = 1
         AND EXISTS (SELECT 1 FROM push_subscriptions ps WHERE ps.user_id = u.id)`
    )
    .all();

  for (const row of rows) {
    if (row.paused_until && new Date(row.paused_until).getTime() > now.getTime()) continue;
    const { dateStr, hour, minute } = getZonedParts(now, row.timezone || "Asia/Kolkata");
    if (hour < row.start_hour || hour > row.end_hour) continue;

    const interval = Math.max(15, row.interval_minutes || 60);
    const slotIndex = Math.floor(((hour - row.start_hour) * 60 + minute) / interval);
    const slotKey = `${dateStr}-slot-${slotIndex}`;
    if (row.last_sent_slot === slotKey) continue;

    const subs = db
      .prepare("SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = ?")
      .all(row.id);

    let sent = 0;
    for (const sub of subs) {
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          JSON.stringify({
            title: "Jauhar Exam Preparation",
            body: `Time is running out. Complete your syllabus, ${row.name}!`,
            url: "/",
          })
        );
        sent++;
      } catch (err) {
        if (err?.statusCode === 404 || err?.statusCode === 410) {
          db.prepare("DELETE FROM push_subscriptions WHERE id = ?").run(sub.id);
        }
      }
    }
    if (sent > 0) {
      db.prepare("UPDATE reminder_settings SET last_sent_slot = ? WHERE user_id = ?").run(slotKey, row.id);
      console.log(`[${now.toISOString()}] Sent ${sent} push reminder(s) to ${row.name} (${slotKey})`);
    }
  }
}

console.log("Jauhar Exam Preparation Web Push Scheduler running (checking every 60s)...");
tick().catch(console.error);
setInterval(() => tick().catch(console.error), 60 * 1000);
