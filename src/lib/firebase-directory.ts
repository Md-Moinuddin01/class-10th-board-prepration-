import crypto from "node:crypto";

export interface FirebaseDirectoryUser {
  uid: string;
  userId: string;
  name: string;
  email: string;
  createdAt: string;
  lastSignedInAt: string;
}

/**
 * Verified Firebase Auth accounts exported from project `jauhar-xm-pre`
 * so accounts created before Vercel Blob sync still appear immediately in Admin.
 */
export const KNOWN_FIREBASE_USERS: FirebaseDirectoryUser[] = [
  {
    uid: "eN8Ay7Mhb6btNujOGsvmyTHSIA72",
    userId: "g-eN8Ay7Mhb6btNujOGsvmyTHSIA72",
    name: "Md Jauharimam",
    email: "mdjauharimam454@gmail.com",
    createdAt: "2026-12-18T02:03:15.021Z",
    lastSignedInAt: "2026-12-18T02:03:15.021Z",
  },
  {
    uid: "sNR0zVf3dzP8bwpNvwBXd6RCsV62",
    userId: "g-sNR0zVf3dzP8bwpNvwBXd6RCsV62",
    name: "mdmoinuddin ggits",
    email: "mdmoinuddin.ggits.al24@ggits.net",
    createdAt: "2026-12-17T20:58:52.843Z",
    lastSignedInAt: "2026-12-20T11:45:46.286Z",
  },
  {
    uid: "XhdTJfARI7TFc4AsZskTdi7FrIC3",
    userId: "g-XhdTJfARI7TFc4AsZskTdi7FrIC3",
    name: "md moinuddin",
    email: "moin26795@gmail.com",
    createdAt: "2026-12-23T18:26:08.731Z",
    lastSignedInAt: "2026-12-23T18:26:08.731Z",
  },
];

declare global {
  // eslint-disable-next-line no-var
  var __jauharFirebaseDirCache: { items: FirebaseDirectoryUser[]; expiresAt: number } | undefined;
}

function base64Url(input: Buffer | string): string {
  return Buffer.from(input).toString("base64url");
}

async function fetchGoogleAccessToken(sa: {
  client_email: string;
  private_key: string;
}): Promise<string | null> {
  const nowSec = Math.floor(Date.now() / 1000);
  const header = base64Url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = base64Url(
    JSON.stringify({
      iss: sa.client_email,
      scope: "https://www.googleapis.com/auth/identitytoolkit https://www.googleapis.com/auth/cloud-platform",
      aud: "https://oauth2.googleapis.com/token",
      iat: nowSec,
      exp: nowSec + 3600,
    })
  );
  const unsigned = `${header}.${claim}`;
  const signer = crypto.createSign("RSA-SHA256");
  signer.update(unsigned);
  const sig = signer.sign(sa.private_key).toString("base64url");
  const assertion = `${unsigned}.${sig}`;

  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });
  if (!tokenRes.ok) return null;
  const json = (await tokenRes.json()) as { access_token?: string };
  return json.access_token || null;
}

/**
 * Returns all known Firebase Auth users plus live Identity Toolkit accounts
 * when FIREBASE_SERVICE_ACCOUNT_JSON is configured in server env vars.
 */
export async function getFirebaseDirectoryUsers(opts?: {
  force?: boolean;
}): Promise<{ users: FirebaseDirectoryUser[]; liveSyncEnabled: boolean }> {
  const rawSa = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
  const liveSyncEnabled = Boolean(rawSa);

  if (!opts?.force && globalThis.__jauharFirebaseDirCache && globalThis.__jauharFirebaseDirCache.expiresAt > Date.now()) {
    return { users: globalThis.__jauharFirebaseDirCache.items, liveSyncEnabled };
  }

  const byEmail = new Map<string, FirebaseDirectoryUser>();
  for (const u of KNOWN_FIREBASE_USERS) {
    byEmail.set(u.email.toLowerCase(), u);
  }

  if (rawSa) {
    try {
      const sa = JSON.parse(rawSa) as {
        project_id?: string;
        client_email?: string;
        private_key?: string;
      };
      if (sa.client_email && sa.private_key) {
        const token = await fetchGoogleAccessToken({
          client_email: sa.client_email,
          private_key: sa.private_key,
        });
        const projectId = sa.project_id || process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "jauhar-xm-pre";
        if (token) {
          let nextPageToken: string | undefined;
          do {
            const url = new URL(
              `https://identitytoolkit.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/accounts:batchGet`
            );
            url.searchParams.set("maxResults", "500");
            if (nextPageToken) url.searchParams.set("nextPageToken", nextPageToken);

            const res = await fetch(url.toString(), {
              headers: { Authorization: `Bearer ${token}` },
            });
            if (!res.ok) break;
            const data = (await res.json()) as {
              users?: Array<{
                localId?: string;
                email?: string;
                displayName?: string;
                createdAt?: string;
                lastLoginAt?: string;
              }>;
              nextPageToken?: string;
            };

            for (const fb of data.users || []) {
              if (!fb.localId || !fb.email) continue;
              const email = fb.email.toLowerCase();
              const createdIso = fb.createdAt
                ? new Date(Number(fb.createdAt)).toISOString()
                : new Date().toISOString();
              const lastIso = fb.lastLoginAt
                ? new Date(Number(fb.lastLoginAt)).toISOString()
                : createdIso;
              byEmail.set(email, {
                uid: fb.localId,
                userId: `g-${fb.localId}`,
                name: (fb.displayName || email.split("@")[0]).slice(0, 80),
                email,
                createdAt: createdIso,
                lastSignedInAt: lastIso,
              });
            }
            nextPageToken = data.nextPageToken;
          } while (nextPageToken);
        }
      }
    } catch {
      // Keep directory fallback on service account parse/network error
    }
  }

  const items = Array.from(byEmail.values());
  globalThis.__jauharFirebaseDirCache = { items, expiresAt: Date.now() + 60_000 };
  return { users: items, liveSyncEnabled };
}
