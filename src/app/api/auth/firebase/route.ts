import crypto from "node:crypto";
import { after, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { ensureCoreSeeded, seedUserDefaults } from "@/lib/seed";
import { createSession, SESSION_COOKIE_NAME } from "@/lib/auth";
import { firebaseConfig } from "@/lib/firebase";
import { recordActivityFastSqlite, syncUserActivitySnapshot } from "@/lib/activity-store";

export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const idToken = String(body.idToken ?? "").trim();
    const preferredLang = body.preferred_lang === "hi" ? "hi" : "en";
    const secondLang = body.second_language === "urdu" ? "urdu" : "sanskrit";

    if (!idToken) {
      return NextResponse.json({ error: "Missing Firebase ID token." }, { status: 400 });
    }

    const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY || firebaseConfig.apiKey;
    const verifyRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken }),
      }
    );

    if (!verifyRes.ok) {
      return NextResponse.json({ error: "Invalid or expired Firebase session." }, { status: 401 });
    }

    const verifyData = (await verifyRes.json()) as {
      users?: Array<{
        localId: string;
        email?: string;
        displayName?: string;
      }>;
    };

    const fbUser = verifyData.users?.[0];
    if (!fbUser || !fbUser.localId || !fbUser.email) {
      return NextResponse.json(
        { error: "Google account email is required to create your study profile." },
        { status: 400 }
      );
    }

    ensureCoreSeeded();
    const db = getDb();
    const email = fbUser.email.toLowerCase();
    const displayName = (fbUser.displayName || email.split("@")[0]).slice(0, 80);

    let user = db
      .prepare(
        "SELECT id, name, email, role, preferred_lang, second_language, wallpaper_choice FROM users WHERE google_id = ? OR email = ?"
      )
      .get(fbUser.localId, email) as
      | {
          id: string;
          name: string;
          email: string;
          role: "student" | "admin";
          preferred_lang: "en" | "hi";
          second_language: "sanskrit" | "urdu";
          wallpaper_choice: number;
        }
      | undefined;

    const adminEmail = (process.env.ADMIN_EMAIL || "").trim().toLowerCase();
    const isAdminEmail = Boolean(adminEmail && email === adminEmail);

    if (!user) {
      const role = isAdminEmail ? "admin" : "student";
      const userId = `g-${fbUser.localId}`;
      db.prepare(`
        INSERT OR IGNORE INTO users (id, name, email, google_id, role, preferred_lang, second_language, wallpaper_choice, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)
      `).run(userId, displayName, email, fbUser.localId, role, preferredLang, secondLang, new Date().toISOString());

      user = db
        .prepare(
          "SELECT id, name, email, role, preferred_lang, second_language, wallpaper_choice FROM users WHERE google_id = ? OR LOWER(email) = ?"
        )
        .get(fbUser.localId, email) as NonNullable<typeof user>;
    } else {
      const nextRole = isAdminEmail ? "admin" : user.role;
      db.prepare("UPDATE users SET google_id = COALESCE(google_id, ?), role = ? WHERE id = ?").run(
        fbUser.localId,
        nextRole,
        user.id
      );
      user = { ...user, role: nextRole };
    }

    seedUserDefaults(user.id);
    recordActivityFastSqlite(user.id, { incrementLogin: true });
    // Persist snapshot immediately so Admin sees new Google users without delay
    await syncUserActivitySnapshot(user.id, {
      incrementLogin: true,
      alreadyRecordedLocally: true,
    }).catch(() => {});
    const { token, expiresAt } = createSession(user.id);

    const res = NextResponse.json({ user });
    res.cookies.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      expires: expiresAt,
    });
    return res;
  } catch (err) {
    console.error("Firebase auth verify error:", err);
    return NextResponse.json({ error: "Google Sign-In failed." }, { status: 500 });
  }
}
