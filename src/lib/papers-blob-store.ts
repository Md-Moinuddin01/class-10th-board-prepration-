import { del, get, put } from "@vercel/blob";

const UPLOADED_MANIFEST_PATH = "papers/uploads/manifest.json";
const UPLOADED_FILES_PREFIX = "papers/uploads/";

export interface BlobPaperRecord {
  id: string;
  subject_id: string;
  year: number;
  shift: string;
  title: string;
  file_path: string;
  file_size: number;
  original_filename: string;
  is_official: number;
  uploaded_by: string;
  uploaded_at: string;
}

export function isPaperBlobEnabled(): boolean {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN);
}

export async function listBlobPapers(): Promise<BlobPaperRecord[]> {
  if (!isPaperBlobEnabled()) return [];
  try {
    const res = await get(UPLOADED_MANIFEST_PATH, { access: "private" });
    if (!res || res.statusCode !== 200 || !res.stream) return [];
    const text = await new Response(res.stream).text();
    const parsed = JSON.parse(text);
    return Array.isArray(parsed) ? (parsed as BlobPaperRecord[]) : [];
  } catch {
    return [];
  }
}

async function saveManifest(records: BlobPaperRecord[]): Promise<void> {
  await put(UPLOADED_MANIFEST_PATH, JSON.stringify(records), {
    access: "private",
    allowOverwrite: true,
    contentType: "application/json",
  });
}

export async function saveBlobPaper(record: BlobPaperRecord, buffer: Buffer): Promise<void> {
  if (!isPaperBlobEnabled()) return;

  await put(`${UPLOADED_FILES_PREFIX}${record.file_path}`, buffer, {
    access: "private",
    allowOverwrite: true,
    contentType: "application/pdf",
  });

  const existing = await listBlobPapers();
  const prevSameSlot = existing.find(
    (r) =>
      r.id === record.id ||
      (r.subject_id === record.subject_id && r.year === record.year && r.shift === record.shift)
  );
  if (prevSameSlot && prevSameSlot.file_path !== record.file_path) {
    await del(`${UPLOADED_FILES_PREFIX}${prevSameSlot.file_path}`).catch(() => {});
  }

  const next = existing.filter(
    (r) =>
      r.id !== record.id &&
      !(r.subject_id === record.subject_id && r.year === record.year && r.shift === record.shift)
  );
  next.push(record);
  await saveManifest(next);
}

export async function getBlobPaperBuffer(filePath: string): Promise<Buffer | null> {
  if (!isPaperBlobEnabled()) return null;
  try {
    const res = await get(`${UPLOADED_FILES_PREFIX}${filePath}`, { access: "private" });
    if (!res || res.statusCode !== 200 || !res.stream) return null;
    const arrBuf = await new Response(res.stream).arrayBuffer();
    return Buffer.from(arrBuf);
  } catch {
    return null;
  }
}

export async function deleteBlobPaper(paperId: string, filePath?: string | null): Promise<void> {
  if (!isPaperBlobEnabled()) return;
  const existing = await listBlobPapers();
  const target = existing.find((r) => r.id === paperId || (filePath && r.file_path === filePath));
  if (target) {
    await del(`${UPLOADED_FILES_PREFIX}${target.file_path}`).catch(() => {});
    const next = existing.filter((r) => r.id !== target.id);
    await saveManifest(next);
  } else if (filePath) {
    await del(`${UPLOADED_FILES_PREFIX}${filePath}`).catch(() => {});
  }
}
