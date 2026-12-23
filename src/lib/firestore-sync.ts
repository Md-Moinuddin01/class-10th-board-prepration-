"use client";

import {
  collection,
  doc,
  getDoc,
  getDocs,
  getFirestore,
  setDoc,
  Firestore,
} from "firebase/firestore";
import { onAuthStateChanged } from "firebase/auth";
import { getFirebaseAuth, getFirebaseClientApp } from "./firebase";

let cachedFs: Firestore | null = null;

async function getClientFirestore(): Promise<{ db: Firestore; uid: string } | null> {
  if (typeof window === "undefined") return null;
  const app = getFirebaseClientApp();
  const auth = getFirebaseAuth();
  if (!app || !auth) return null;

  if (!cachedFs) {
    cachedFs = getFirestore(app);
  }

  if (auth.currentUser?.uid) {
    return { db: cachedFs, uid: auth.currentUser.uid };
  }

  const uid = await new Promise<string | null>((resolve) => {
    const timer = setTimeout(() => {
      unsub();
      resolve(null);
    }, 1500);
    const unsub = onAuthStateChanged(
      auth,
      (u) => {
        clearTimeout(timer);
        unsub();
        resolve(u?.uid || null);
      },
      () => {
        clearTimeout(timer);
        unsub();
        resolve(null);
      }
    );
  });

  if (!uid) return null;
  return { db: cachedFs, uid };
}

export interface FirestoreUserSummary {
  totalChapters: number;
  completedChapters: number;
  syllabusPct: number;
  totalAnswered: number;
  totalCorrect: number;
  accuracyPct: number;
  studyStreak: number;
  todayQuestions: number;
}

export interface FirestoreTiming {
  activeSeconds: number;
  openCount: number;
  openTimestamps: string[];
}

export interface FirestoreAttemptItem {
  questionId: string;
  selectedIndex: number;
  isCorrect: boolean;
  updatedAt: string;
}

export interface FirestoreChapterDoc {
  uid: string;
  chapterId: string;
  isCompleted: boolean;
  answeredCount: number;
  correctCount: number;
  attempts?: FirestoreAttemptItem[];
  sessions?: Array<{
    id: string;
    mode: "next10" | "retry" | "set";
    total_questions: number;
    correct_count: number;
    wrong_count: number;
    items: unknown[];
    completed_at: string;
  }>;
  updatedAt: string;
}

export interface FirestoreUserDoc {
  uid: string;
  name: string;
  email: string;
  preferredLang: "en" | "hi";
  secondLanguage: "sanskrit" | "urdu";
  lastTab?: string;
  lastChapterId?: string | null;
  summary?: FirestoreUserSummary;
  timing?: FirestoreTiming;
  studyDates?: Array<{ studyDate: string; questionsAnswered: number }>;
  createdAt: string;
  updatedAt: string;
}

export async function syncUserSummaryToFirestore(params: {
  name: string;
  email: string;
  preferredLang: "en" | "hi";
  secondLanguage: "sanskrit" | "urdu";
  lastTab?: string;
  lastChapterId?: string | null;
  summary?: FirestoreUserSummary;
  timing?: FirestoreTiming;
  studyDates?: Array<{ studyDate: string; questionsAnswered: number }>;
}): Promise<void> {
  const ctx = await getClientFirestore();
  if (!ctx) return;

  try {
    const userRef = doc(ctx.db, "users", ctx.uid);
    const existing = await getDoc(userRef).catch(() => null);
    const createdAt =
      existing && existing.exists() && typeof existing.data().createdAt === "string"
        ? (existing.data().createdAt as string)
        : new Date().toISOString();

    const payload: FirestoreUserDoc = {
      uid: ctx.uid,
      name: params.name.slice(0, 80) || "Student",
      email: params.email,
      preferredLang: params.preferredLang,
      secondLanguage: params.secondLanguage,
      createdAt,
      updatedAt: new Date().toISOString(),
    };
    if (params.lastTab) payload.lastTab = params.lastTab;
    if (params.lastChapterId !== undefined) payload.lastChapterId = params.lastChapterId;
    if (params.summary) payload.summary = params.summary;
    if (params.timing) {
      payload.timing = {
        activeSeconds: Math.max(0, Number(params.timing.activeSeconds) || 0),
        openCount: Math.max(0, Number(params.timing.openCount) || 0),
        openTimestamps: Array.isArray(params.timing.openTimestamps)
          ? params.timing.openTimestamps.slice(0, 100)
          : [],
      };
    }
    if (params.studyDates && params.studyDates.length > 0) {
      payload.studyDates = params.studyDates.slice(0, 365);
    }

    await setDoc(userRef, payload, { merge: true });
  } catch {
    // Non-fatal fallback: Vercel Blob & SQLite remain primary server store
  }
}

export async function syncChapterToFirestore(chapter: {
  chapterId: string;
  isCompleted: boolean;
  answeredCount: number;
  correctCount: number;
  attempts?: FirestoreAttemptItem[];
  sessions?: FirestoreChapterDoc["sessions"];
}): Promise<void> {
  const ctx = await getClientFirestore();
  if (!ctx) return;

  try {
    const chRef = doc(ctx.db, "users", ctx.uid, "chapters", chapter.chapterId);
    const docPayload: FirestoreChapterDoc = {
      uid: ctx.uid,
      chapterId: chapter.chapterId,
      isCompleted: Boolean(chapter.isCompleted),
      answeredCount: Math.max(0, Number(chapter.answeredCount) || 0),
      correctCount: Math.max(0, Number(chapter.correctCount) || 0),
      updatedAt: new Date().toISOString(),
    };
    if (Array.isArray(chapter.attempts)) {
      docPayload.attempts = chapter.attempts.slice(0, 250);
    }
    if (Array.isArray(chapter.sessions)) {
      docPayload.sessions = chapter.sessions.slice(0, 100);
    }
    await setDoc(chRef, docPayload, { merge: true });
  } catch {
    // Non-fatal
  }
}

export async function loadUserRestoreBundleFromFirestore(): Promise<{
  userDoc: FirestoreUserDoc | null;
  chapterDocs: FirestoreChapterDoc[];
} | null> {
  const ctx = await getClientFirestore();
  if (!ctx) return null;

  try {
    const [userSnap, chaptersSnap] = await Promise.all([
      getDoc(doc(ctx.db, "users", ctx.uid)),
      getDocs(collection(ctx.db, "users", ctx.uid, "chapters")),
    ]);

    const userDoc = userSnap.exists() ? (userSnap.data() as FirestoreUserDoc) : null;
    const chapterDocs: FirestoreChapterDoc[] = [];
    chaptersSnap.forEach((d) => {
      chapterDocs.push(d.data() as FirestoreChapterDoc);
    });
    return { userDoc, chapterDocs };
  } catch {
    return null;
  }
}
