import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { ensureSeeded, seedUserDefaults } from "@/lib/seed";
import { createSession, SESSION_COOKIE_NAME, verifyPassword } from "@/lib/auth";

export async function POST(req: Request) {
  try {
    ensureSeeded();
    const body = await req.json();
    const email = String(body.email ?? "").trim().toLowerCase();
    const password = String(body.password ?? "");

    if (!email || !password) {
      return NextResponse.json({ error: "Email and password are required." }, { status: 400 });
    }

    const db = getDb();
    const user = db
      .prepare(
        "SELECT id, name, email, password_hash, role, preferred_lang, second_language, wallpaper_choice FROM users WHERE email = ?"
      )
      .get(email) as
      | {
          id: string;
          name: string;
          email: string;
          password_hash: string | null;
          role: "student" | "admin";
          preferred_lang: "en" | "hi";
          second_language: "sanskrit" | "urdu";
          wallpaper_choice: number;
        }
      | undefined;

    if (!user || !user.password_hash || !verifyPassword(password, user.password_hash)) {
      return NextResponse.json({ error: "Invalid email or password." }, { status: 401 });
    }

    seedUserDefaults(user.id);
    const { token, expiresAt } = createSession(user.id);

    const res = NextResponse.json({
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        preferred_lang: user.preferred_lang,
        second_language: user.second_language,
        wallpaper_choice: user.wallpaper_choice ?? 1,
      },
    });
    res.cookies.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      expires: expiresAt,
    });
    return res;
  } catch (err) {
    console.error("Login error:", err);
    return NextResponse.json({ error: "Login failed." }, { status: 500 });
  }
}
