import { getCurrentUser, isAdminAuthorized } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { ensureCoreSeeded, getSeededQuestionCounts } from "@/lib/seed";
import { AdminPortal } from "@/components/AdminPortal";
import { ChapterItem, SubjectItem } from "@/components/SubjectsView";

export const dynamic = "force-dynamic";

export default async function AdminPage() {
  ensureCoreSeeded();
  const seededCounts = getSeededQuestionCounts();
  const user = await getCurrentUser();
  const unlocked = await isAdminAuthorized(user);
  const db = getDb();

  const rawSubjects = db
    .prepare("SELECT * FROM subjects ORDER BY sort_order ASC")
    .all() as unknown as SubjectItem[];
  const rawChapters = db
    .prepare(
      `SELECT c.*, COALESCE(q.published_count, 0) as published_count,
              0 as is_completed, 0 as answered_count, 0 as correct_count, 0 as retry_count
       FROM chapters c
       LEFT JOIN (
         SELECT chapter_id, COUNT(*) as published_count
         FROM questions WHERE status = 'published'
         GROUP BY chapter_id
       ) q ON q.chapter_id = c.id
       ORDER BY c.subject_id, c.sort_order ASC`
    )
    .all() as unknown as ChapterItem[];

  // Convert node:sqlite null-prototype rows into plain objects for Client Components
  const subjects: SubjectItem[] = rawSubjects.map((s) => ({ ...s }));
  const chapters: ChapterItem[] = rawChapters.map((c) => ({
    ...c,
    published_count: Math.max(c.published_count, seededCounts.get(c.id) ?? 0),
  }));

  return (
    <AdminPortal
      initialUnlocked={unlocked}
      loggedIn={Boolean(user)}
      userRole={user?.role || null}
      lang={user?.preferred_lang || "en"}
      subjects={subjects}
      chapters={chapters}
    />
  );
}
