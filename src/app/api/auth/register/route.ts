import { NextResponse } from "next/server";

export async function POST() {
  return NextResponse.json(
    {
      error: "Account creation is disabled. Students must sign in with Google.",
    },
    { status: 403 }
  );
}
