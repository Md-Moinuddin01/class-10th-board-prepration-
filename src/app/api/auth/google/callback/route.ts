import crypto from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { ensureSeeded, seedUserDefaults } from "@/lib/seed";
import { createSession, SESSION_COOKIE_NAME } from "@/lib/auth";

export async function GET(req: Request) {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  const url = new URL(req.url);
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || url.origin;

  if (!clientId || !clientSecret) {
    return NextResponse.redirect(`${appUrl}/login?error=google_not_configured`);
  }

  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const cookieStore = await cookies();
  const savedState = cookieStore.get("google_oauth_state")?.value;

  if (!code || !state || !savedState || state !== savedState) {
    return NextResponse.redirect(`${appUrl}/login?error=google_state_mismatch`);
  }

  try {
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: `${appUrl}/api/auth/google/callback`,
        grant_type: "authorization_code",
      }),
    });

    if (!tokenRes.ok) {
      return NextResponse.redirect(`${appUrl}/login?error=google_token_failed`);
    }

    const tokenData = (await tokenRes.json()) as { access_token?: string };
    if (!tokenData.access_token) {
      return NextResponse.redirect(`${appUrl}/login?error=google_no_token`);
    }

    const profileRes = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    if (!profileRes.ok) {
      return NextResponse.redirect(`${appUrl}/login?error=google_profile_failed`);
    }

    const profile = (await profileRes.json()) as {
      id: string;
      email: string;
      name?: string;
    };

    ensureSeeded();
    const db = getDb();
    const email = profile.email.toLowerCase();
    const displayName = (profile.name || email.split("@")[0]).slice(0, 80);

    let user = db
      .prepare("SELECT id FROM users WHERE google_id = ? OR email = ?")
      .get(profile.id, email) as { id: string } | undefined;

    if (!user) {
      const adminEmail = (process.env.ADMIN_EMAIL || "").trim().toLowerCase();
      const role = adminEmail && email === adminEmail ? "admin" : "student";
      const userId = crypto.randomUUID();
      db.prepare(`
        INSERT INTO users (id, name, email, google_id, role, preferred_lang, second_language, wallpaper_choice, created_at)
        VALUES (?, ?, ?, ?, ?, 'en', 'sanskrit', 1, ?)
      `).run(userId, displayName, email, profile.id, role, new Date().toISOString());
      user = { id: userId };
    } else {
      db.prepare("UPDATE users SET google_id = COALESCE(google_id, ?) WHERE id = ?").run(
        profile.id,
        user.id
      );
    }

    seedUserDefaults(user.id);
    const { token, expiresAt } = createSession(user.id);

    const res = NextResponse.redirect(`${appUrl}/`);
    res.cookies.delete("google_oauth_state");
    res.cookies.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      expires: expiresAt,
    });
    return res;
  } catch (err) {
    console.error("Google OAuth callback error:", err);
    return NextResponse.redirect(`${appUrl}/login?error=google_error`);
  }
}
