import { NextResponse } from "next/server";
import { getCurrentUser, isAdminAuthorized } from "@/lib/auth";
import { listAllUserActivities } from "@/lib/activity-store";

export async function GET() {
  const user = await getCurrentUser();
  if (!(await isAdminAuthorized(user))) {
    return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  }

  const users = await listAllUserActivities();
  const studentCount = users.filter((u) => u.role !== "admin").length;
  const activeSubscribers = users.filter((u) => u.pushDevices > 0).length;

  return NextResponse.json({
    totalUsers: users.length,
    studentCount,
    activeSubscribers,
    users,
  });
}
