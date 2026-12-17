import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { syncUserActivitySnapshot } from "@/lib/activity-store";

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json().catch(() => ({}));
  const addMinutes = Number(body.addMinutes) === 1 ? 1 : 0;

  const snapshot = await syncUserActivitySnapshot(user.id, { addMinutes }).catch(() => null);
  return NextResponse.json({ ok: true, activeMinutes: snapshot?.activeMinutes ?? 0 });
}
