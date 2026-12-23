import { after, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { recordActivityFastSqlite, syncUserActivitySnapshot } from "@/lib/activity-store";

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json().catch(() => ({}));
  const recordOpen = body.event === "app_open";
  const addSeconds = Number.isFinite(Number(body.addSeconds)) ? Number(body.addSeconds) : 0;
  const addMinutes = Number.isFinite(Number(body.addMinutes)) ? Number(body.addMinutes) : 0;
  const lastTab = typeof body.lastTab === "string" ? body.lastTab.slice(0, 30) : undefined;
  const lastChapterId =
    body.lastChapterId === null
      ? null
      : typeof body.lastChapterId === "string"
      ? body.lastChapterId.slice(0, 100)
      : undefined;

  const stats = recordActivityFastSqlite(user.id, {
    addSeconds,
    addMinutes,
    recordOpen,
    lastTab,
    lastChapterId,
  });

  after(async () => {
    await syncUserActivitySnapshot(user.id, {
      addSeconds,
      addMinutes,
      recordOpen,
      lastTab,
      lastChapterId,
      alreadyRecordedLocally: true,
    }).catch(() => {});
  });

  return NextResponse.json({
    ok: true,
    activeSeconds: stats.activeSeconds,
    activeMinutes: stats.activeMinutes,
    openCount: stats.openCount,
  });
}
