import crypto from "node:crypto";
import { after, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { ensureCoreSeeded, seedUserDefaults } from "@/lib/seed";
import {
  ADMIN_COOKIE_NAME,
  createAdminUnlockToken,
  createSession,
  SESSION_COOKIE_NAME,
  verifyAdminPassword,
} from "@/lib/auth";
import { recordActivityFastSqlite, syncUserActivitySnapshot } from "@/lib/activity-store";

export async function POST(req: Request) {
  try {
    ensureCoreSeeded();
    const body = await req.json().catch(() => ({}));
    const email = String(body.email ?? "").trim().toLowerCase();
    const password = String(body.password ?? "");

    const expectedAdminEmail = (process.env.ADMIN_EMAIL || "").trim().toLowerCase();

    if (!email || !password) {
      return NextResponse.json({ error: "Email and password are required." }, { status: 400 });
    }

    if (!expectedAdminEmail || email !== expectedAdminEmail || !verifyAdminPassword(password)) {
      return NextResponse.json({ error: "Invalid admin email or password." }, { status: 401 });
    }

    const db = getDb();
    let userRow = db
      .prepare(
        "SELECT id, name, email, role, preferred_lang, second_language, wallpaper_choice FROM users WHERE LOWER(email) = ?"
      )
      .get(expectedAdminEmail) as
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

    if (!userRow) {
      const adminId = `admin-${crypto.createHash("sha256").update(expectedAdminEmail).digest("hex").slice(0, 16)}`;
      const now = new Date().toISOString();
      db.prepare(
        `INSERT OR IGNORE INTO users (id, name, email, role, preferred_lang, second_language, wallpaper_choice, last_seen_at, active_minutes, login_count, created_at)
         VALUES (?, 'Admin', ?, 'admin', 'en', 'sanskrit', 1, ?, 0, 1, ?)`
      ).run(adminId, expectedAdminEmail, now, now);

      userRow = db
        .prepare(
          "SELECT id, name, email, role, preferred_lang, second_language, wallpaper_choice FROM users WHERE LOWER(email) = ?"
        )
        .get(expectedAdminEmail) as NonNullable<typeof userRow>;
    } else if (userRow.role !== "admin") {
      db.prepare("UPDATE users SET role = 'admin' WHERE id = ?").run(userRow.id);
      userRow = { ...userRow, role: "admin" };
    }

    seedUserDefaults(userRow.id);
    recordActivityFastSqlite(userRow.id, { incrementLogin: true });
    after(async () => {
      await syncUserActivitySnapshot(userRow.id, {
        incrementLogin: true,
        alreadyRecordedLocally: true,
      }).catch(() => {});
    });

    const { token, expiresAt } = createSession(userRow.id);
    const adminToken = createAdminUnlockToken(userRow.id);

    const res = NextResponse.json({ user: userRow, isAdmin: true });
    res.cookies.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      expires: expiresAt,
    });
    res.cookies.set(ADMIN_COOKIE_NAME, adminToken.token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      expires: adminToken.expiresAt,
    });
    return res;
  } catch (err) {
    console.error("Admin login error:", err);
    return NextResponse.json({ error: "Login failed" }, { status: 500 });
  }
}
