import { NextResponse } from "next/server";
import { getCurrentUser, isAdminAuthorized } from "@/lib/auth";
import { getDetailedUserActivity } from "@/lib/activity-store";

export async function GET(
  _req: Request,
  context: { params: Promise<{ userId: string }> }
) {
  const user = await getCurrentUser();
  if (!(await isAdminAuthorized(user))) {
    return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  }

  const { userId } = await context.params;
  const decodedId = decodeURIComponent(userId);
  const detail = await getDetailedUserActivity(decodedId);
  if (!detail) {
    return NextResponse.json({ error: "User not found." }, { status: 404 });
  }

  return NextResponse.json(detail);
}
