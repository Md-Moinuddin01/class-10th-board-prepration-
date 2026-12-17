import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { getDb } from "@/lib/db";

function readPaperBuffer(filePath: string): Buffer | null {
  const baseName = path.basename(filePath);
  if (!baseName || baseName !== filePath) return null;

  const tmpPath = path.join(/*turbopackIgnore: true*/ "/tmp", "jauhar-papers", baseName);
  if (fs.existsSync(/*turbopackIgnore: true*/ tmpPath)) {
    return fs.readFileSync(/*turbopackIgnore: true*/ tmpPath);
  }

  const bundledPath = path.join(process.cwd(), "storage", "papers", baseName);
  if (fs.existsSync(bundledPath)) {
    return fs.readFileSync(bundledPath);
  }

  return null;
}

export async function GET(
  req: Request,
  context: { params: Promise<{ paperId: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { paperId } = await context.params;
  const url = new URL(req.url);
  const isDownload = url.searchParams.get("download") === "1";

  const db = getDb();
  const paper = db
    .prepare("SELECT title, file_path, original_filename FROM papers WHERE id = ?")
    .get(paperId) as
    | { title: string; file_path: string | null; original_filename: string | null }
    | undefined;

  if (!paper || !paper.file_path) {
    return NextResponse.json({ error: "PDF not added yet" }, { status: 404 });
  }

  const fileBuf = readPaperBuffer(paper.file_path);
  if (!fileBuf) {
    return NextResponse.json({ error: "PDF file missing on server" }, { status: 404 });
  }

  const downloadName = (paper.original_filename || `${paperId}.pdf`).replace(/[^a-zA-Z0-9._-]/g, "_");

  return new NextResponse(new Uint8Array(fileBuf), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${isDownload ? "attachment" : "inline"}; filename="${downloadName}"`,
      "Content-Length": String(fileBuf.length),
      "Cache-Control": "private, max-age=3600",
    },
  });
}
