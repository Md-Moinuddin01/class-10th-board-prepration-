import { NextResponse } from "next/server";
import { encodeSignedSession, getCurrentUser, SESSION_COOKIE_NAME } from "@/lib/auth";
import { getDb } from "@/lib/db";

export async function GET() {
  const user = await getCurrentUser();
  const googleEnabled = Boolean(
    process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
  );
  const aiEnabled = Boolean(process.env.GEMINI_API_KEY || process.env.OPENAI_API_KEY);
  return NextResponse.json({
    user,
    capabilities: {
      googleOAuth: googleEnabled,
      aiAssistant: aiEnabled,
      webPushPublicKey: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || null,
    },
  });
}

export async function PATCH(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json();
  const name = typeof body.name === "string" && body.name.trim().length >= 2
    ? body.name.trim().slice(0, 80)
    : user.name;
  const preferred_lang = body.preferred_lang === "hi" ? "hi" : body.preferred_lang === "en" ? "en" : user.preferred_lang;
  const second_language = body.second_language === "urdu" ? "urdu" : body.second_language === "sanskrit" ? "sanskrit" : user.second_language;
  const wallpaper_choice = [1, 2, 3, 4, 5].includes(Number(body.wallpaper_choice))
    ? Number(body.wallpaper_choice)
    : user.wallpaper_choice;

  const db = getDb();
  db.prepare(`
    UPDATE users
    SET name = ?, preferred_lang = ?, second_language = ?, wallpaper_choice = ?
    WHERE id = ?
  `).run(name, preferred_lang, second_language, wallpaper_choice, user.id);

  const updatedUser = {
    ...user,
    name,
    preferred_lang,
    second_language,
    wallpaper_choice,
  };
  const { token, expiresAt } = encodeSignedSession(updatedUser);

  const res = NextResponse.json({ user: updatedUser });
  res.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  });
  return res;
}
