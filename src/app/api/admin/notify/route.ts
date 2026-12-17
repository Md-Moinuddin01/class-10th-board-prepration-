import { NextResponse } from "next/server";
import { getCurrentUser, isAdminAuthorized } from "@/lib/auth";
import { listAllPushRecords } from "@/lib/push-store";
import { sendPushToUser } from "@/lib/push-scheduler";

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!(await isAdminAuthorized(user))) {
    return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  }

  const body = await req.json().catch(() => ({}));
  const targetUserId = String(body.targetUserId ?? "all").trim();
  const title = String(body.title ?? "").trim().slice(0, 120);
  const message = String(body.message ?? "").trim().slice(0, 500);
  const url = typeof body.url === "string" && body.url.startsWith("/") ? body.url : "/";

  if (!title || !message) {
    return NextResponse.json({ error: "Notification title and message are required." }, { status: 400 });
  }

  let targetIds: string[] = [];
  if (targetUserId === "all") {
    const records = await listAllPushRecords();
    targetIds = records.filter((r) => r.subscriptions.length > 0).map((r) => r.userId);
  } else {
    targetIds = [targetUserId];
  }

  let sent = 0;
  let failed = 0;

  for (const uid of targetIds) {
    const res = await sendPushToUser(uid, {
      title,
      body: message,
      url,
    });
    sent += res.sent;
    failed += res.failed;
  }

  return NextResponse.json({
    ok: true,
    targetedUsers: targetIds.length,
    sent,
    failed,
  });
}
