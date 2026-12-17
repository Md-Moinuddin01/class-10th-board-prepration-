import { NextResponse } from "next/server";
import {
  ADMIN_COOKIE_NAME,
  createAdminUnlockToken,
  getCurrentUser,
  isAdminAuthorized,
  verifyAdminPassword,
} from "@/lib/auth";

export async function GET() {
  const user = await getCurrentUser();
  const unlocked = await isAdminAuthorized(user);
  return NextResponse.json({
    loggedIn: Boolean(user),
    unlocked,
  });
}

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json(
      { error: "Please log in to your account first." },
      { status: 401 }
    );
  }

  const body = await req.json().catch(() => ({}));
  const password = String(body.password ?? "");

  if (!verifyAdminPassword(password)) {
    return NextResponse.json({ error: "Incorrect admin password." }, { status: 403 });
  }

  const { token, expiresAt } = createAdminUnlockToken(user.id);
  const res = NextResponse.json({ ok: true, unlocked: true });
  res.cookies.set(ADMIN_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  });
  return res;
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true, unlocked: false });
  res.cookies.set(ADMIN_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return res;
}
