import { FirebaseApp, getApp, getApps, initializeApp } from "firebase/app";
import { Analytics, getAnalytics, isSupported } from "firebase/analytics";
import {
  Auth,
  GoogleAuthProvider,
  browserLocalPersistence,
  getAuth,
  getRedirectResult,
  onAuthStateChanged,
  setPersistence,
  signInWithPopup,
  signInWithRedirect,
  signOut,
} from "firebase/auth";

export const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY || "AIzaSyAKa9eyV5kSbL26hnsGc6UkaJTJ7ah6F_U",
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || "jauhar-xm-pre.firebaseapp.com",
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "jauhar-xm-pre",
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || "jauhar-xm-pre.firebasestorage.app",
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || "698819456082",
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID || "1:698819456082:web:9e0e9d5e8ebd2958ed038b",
  measurementId: process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID || "G-QRWQ7QJM8H",
};

export function getFirebaseClientApp(): FirebaseApp | null {
  if (typeof window === "undefined") return null;
  if (getApps().length > 0) return getApp();
  // Use same-origin authDomain on deployed HTTPS hosts (proxied via /__/auth/* in next.config.ts)
  // so signInWithRedirect avoids third-party cookie partitioning on Chrome/Safari/Android.
  const isLocal =
    window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1";
  const effectiveConfig = isLocal
    ? firebaseConfig
    : { ...firebaseConfig, authDomain: window.location.host };
  return initializeApp(effectiveConfig);
}

export function getFirebaseAuth(): Auth | null {
  const app = getFirebaseClientApp();
  if (!app) return null;
  const auth = getAuth(app);
  setPersistence(auth, browserLocalPersistence).catch(() => {});
  return auth;
}

export async function getExistingFirebaseIdToken(): Promise<string | null> {
  const auth = getFirebaseAuth();
  if (!auth) return null;
  return new Promise((resolve) => {
    const unsub = onAuthStateChanged(
      auth,
      async (user) => {
        unsub();
        if (!user) {
          resolve(null);
          return;
        }
        try {
          resolve(await user.getIdToken());
        } catch {
          resolve(null);
        }
      },
      () => {
        unsub();
        resolve(null);
      }
    );
  });
}

export function createGoogleProvider(): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: "select_account" });
  return provider;
}

export async function startGoogleRedirectSignIn(): Promise<void> {
  const auth = getFirebaseAuth();
  if (!auth) throw new Error("Firebase Auth is only available in browser.");
  await signInWithRedirect(auth, createGoogleProvider());
}

export async function startGooglePopupSignIn(): Promise<string> {
  const auth = getFirebaseAuth();
  if (!auth) throw new Error("Firebase Auth is only available in browser.");
  const cred = await signInWithPopup(auth, createGoogleProvider());
  return cred.user.getIdToken();
}

export async function checkGoogleRedirectResult(): Promise<string | null> {
  const auth = getFirebaseAuth();
  if (!auth) return null;
  const res = await getRedirectResult(auth);
  if (!res?.user) return null;
  return res.user.getIdToken();
}

export async function signOutFirebase(): Promise<void> {
  const auth = getFirebaseAuth();
  if (!auth) return;
  await signOut(auth).catch(() => {});
}

let analyticsPromise: Promise<Analytics | null> | null = null;

export function initFirebaseAnalytics(): Promise<Analytics | null> {
  if (typeof window === "undefined") return Promise.resolve(null);
  if (analyticsPromise) return analyticsPromise;

  const app = getFirebaseClientApp();
  if (!app) return Promise.resolve(null);

  analyticsPromise = isSupported()
    .then((supported) => (supported ? getAnalytics(app) : null))
    .catch(() => null);
  return analyticsPromise;
}
