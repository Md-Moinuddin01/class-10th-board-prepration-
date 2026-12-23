import { NextResponse } from "next/server";
import { getCurrentUser, isAdminAuthorized } from "@/lib/auth";
import { listAllUserActivities } from "@/lib/activity-store";

export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!(await isAdminAuthorized(user))) {
    return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  }

  const url = new URL(req.url);
  const fresh = url.searchParams.get("fresh") === "1";
  const { users, liveSyncEnabled } = await listAllUserActivities({ force: fresh });

  const studentCount = users.filter((u) => u.role !== "admin").length;
  const activeSubscribers = users.filter((u) => u.pushDevices > 0).length;
  const totalUsageSeconds = users.reduce((acc, u) => acc + (u.activeSeconds || u.activeMinutes * 60), 0);
  const totalAppOpens = users.reduce((acc, u) => acc + (u.openCount || 0), 0);
  const totalQuestionsSolved = users.reduce((acc, u) => acc + (u.totalAnswered || 0), 0);

  return NextResponse.json({
    totalUsers: users.length,
    studentCount,
    activeSubscribers,
    totalUsageSeconds,
    totalUsageMinutes: Math.floor(totalUsageSeconds / 60),
    totalAppOpens,
    totalQuestionsSolved,
    firebaseLiveSyncEnabled: liveSyncEnabled,
    users,
  });
}
