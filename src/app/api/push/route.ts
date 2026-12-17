import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { ensureInProcessScheduler, sendPushToUser } from "@/lib/push-scheduler";
import { getUserPushRecord, saveUserPushRecord } from "@/lib/push-store";

function upsertLocalSub(
  userId: string,
  sub: { endpoint: string; keys: { p256dh: string; auth: string } },
  userAgent: string
) {
  const db = getDb();
  db.prepare(`
    INSERT INTO push_subscriptions (id, user_id, endpoint, p256dh, auth, user_agent, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(endpoint) DO UPDATE SET
      user_id = excluded.user_id,
      p256dh = excluded.p256dh,
      auth = excluded.auth
  `).run(
    crypto.randomUUID(),
    userId,
    String(sub.endpoint),
    String(sub.keys.p256dh),
    String(sub.keys.auth),
    userAgent,
    new Date().toISOString()
  );
}

async function syncPersistentSubscription(
  userId: string,
  userName: string,
  sub: { endpoint: string; keys: { p256dh: string; auth: string } },
  userAgent: string
) {
  upsertLocalSub(userId, sub, userAgent);
  const record = (await getUserPushRecord(userId, userName)) || {
    userId,
    userName,
    settings: {
      enabled: 1,
      paused_until: null,
      start_hour: 6,
      end_hour: 22,
      interval_minutes: 60,
      timezone: "Asia/Kolkata",
      last_sent_slot: null,
    },
    subscriptions: [],
  };
  const now = new Date().toISOString();
  const filtered = record.subscriptions.filter((s) => s.endpoint !== sub.endpoint);
  filtered.push({
    endpoint: String(sub.endpoint),
    p256dh: String(sub.keys.p256dh),
    auth: String(sub.keys.auth),
    userAgent,
    updatedAt: now,
  });
  record.userName = userName;
  record.subscriptions = filtered;
  await saveUserPushRecord(record);
}

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  ensureInProcessScheduler();
  const record = await getUserPushRecord(user.id, user.name);

  return NextResponse.json({
    settings: record?.settings || {
      enabled: 1,
      paused_until: null,
      start_hour: 6,
      end_hour: 22,
      interval_minutes: 60,
      timezone: "Asia/Kolkata",
    },
    subscriptionCount: record?.subscriptions.length ?? 0,
    vapidPublicKey: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() || null,
    vapidConfigured: Boolean(
      process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() && process.env.VAPID_PRIVATE_KEY?.trim()
    ),
  });
}

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  ensureInProcessScheduler();
  const body = await req.json();
  const ua = req.headers.get("user-agent") || "";

  if (body.action === "send_test") {
    const sub = body.subscription;
    if (sub?.endpoint && sub?.keys?.p256dh && sub?.keys?.auth) {
      await syncPersistentSubscription(user.id, user.name, sub, ua);
    }

    try {
      const result = await sendPushToUser(user.id, {
        title: "Jauhar Exam Preparation",
        body: `Time is running out. Complete your syllabus, ${user.name}!`,
        url: "/",
      });
      if (result.sent === 0) {
        return NextResponse.json(
          { error: "No active push subscription found on this browser. Tap 'Enable Web Push' first." },
          { status: 400 }
        );
      }
      return NextResponse.json({ ok: true, sent: result.sent });
    } catch (err) {
      return NextResponse.json(
        { error: err instanceof Error ? err.message : "Push failed" },
        { status: 500 }
      );
    }
  }

  const sub = body.subscription;
  if (!sub?.endpoint || !sub?.keys?.p256dh || !sub?.keys?.auth) {
    return NextResponse.json({ error: "Invalid push subscription object." }, { status: 400 });
  }

  await syncPersistentSubscription(user.id, user.name, sub, ua);
  return NextResponse.json({ ok: true });
}

export async function PATCH(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json();
  const db = getDb();

  const enabled = body.enabled === false || body.enabled === 0 ? 0 : 1;
  const startHour = Math.max(0, Math.min(23, Number(body.start_hour ?? 6)));
  const endHour = Math.max(startHour, Math.min(23, Number(body.end_hour ?? 22)));
  const intervalMinutes = Math.max(15, Math.min(360, Number(body.interval_minutes ?? 60)));

  let pausedUntil: string | null = null;
  if (typeof body.pause_hours === "number" && body.pause_hours > 0) {
    pausedUntil = new Date(Date.now() + body.pause_hours * 3600 * 1000).toISOString();
  } else if (body.paused_until) {
    pausedUntil = String(body.paused_until);
  } else if (body.resume === true) {
    pausedUntil = null;
  }

  db.prepare(`
    INSERT INTO reminder_settings (user_id, enabled, paused_until, start_hour, end_hour, interval_minutes, timezone)
    VALUES (?, ?, ?, ?, ?, ?, 'Asia/Kolkata')
    ON CONFLICT(user_id) DO UPDATE SET
      enabled = excluded.enabled,
      paused_until = excluded.paused_until,
      start_hour = excluded.start_hour,
      end_hour = excluded.end_hour,
      interval_minutes = excluded.interval_minutes
  `).run(user.id, enabled, pausedUntil, startHour, endHour, intervalMinutes);

  const record = await getUserPushRecord(user.id, user.name);
  if (record) {
    record.userName = user.name;
    record.settings = {
      ...record.settings,
      enabled,
      paused_until: pausedUntil,
      start_hour: startHour,
      end_hour: endHour,
      interval_minutes: intervalMinutes,
      timezone: "Asia/Kolkata",
    };
    await saveUserPushRecord(record);
  }

  return NextResponse.json({ ok: true, paused_until: pausedUntil });
}

export async function DELETE(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const body = await req.json().catch(() => ({}));
  const db = getDb();
  if (body.endpoint) {
    db.prepare("DELETE FROM push_subscriptions WHERE user_id = ? AND endpoint = ?").run(
      user.id,
      String(body.endpoint)
    );
  } else {
    db.prepare("DELETE FROM push_subscriptions WHERE user_id = ?").run(user.id);
  }

  const record = await getUserPushRecord(user.id, user.name);
  if (record) {
    record.subscriptions = body.endpoint
      ? record.subscriptions.filter((s) => s.endpoint !== String(body.endpoint))
      : [];
    await saveUserPushRecord(record);
  }

  return NextResponse.json({ ok: true });
}
