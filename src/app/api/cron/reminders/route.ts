import { NextResponse } from "next/server";
import { runReminderCycle } from "@/lib/push-scheduler";

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret) {
    const authHeader = req.headers.get("authorization");
    if (authHeader !== `Bearer ${secret}`) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }
  const stats = await runReminderCycle();
  return NextResponse.json({ ok: true, ...stats });
}
