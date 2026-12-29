import { cert, getApps, initializeApp, type App } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { FieldValue, getFirestore, type Firestore } from "firebase-admin/firestore";
import type { ItineraryPlan } from "../src/types/itinerary";

/**
 * Firebase access for the serverless agent (replaces the old Supabase
 * client).
 *
 * It uses the Admin SDK with a service account, which bypasses the
 * Firestore security rules, so this file is the one place that decides what
 * the agent may touch:
 * - every request is tied to the caller by verifying their Firebase ID
 *   token (signature, expiry, revocation), never by trusting the request;
 * - it only ever writes under `users/{that uid}/itineraries`;
 * - usage counters live in `agentUsage/{day}` (site-wide total) and
 *   `agentUsage/{day}/users/{uid}`, which the rules keep out of reach of
 *   the app, and they only move through consumeUsage() below.
 *
 * Configured on Vercel with FIREBASE_SERVICE_ACCOUNT: the whole service
 * account JSON (Firebase console → Project settings → Service accounts →
 * Generate new private key), pasted as one value. Locally it comes from
 * app/.env. It is server-only and must never get the EXPO_PUBLIC_ prefix.
 */

// Same limits the Supabase version enforced (0004_travel_agent.sql).
const LIMITS = { message: 30, itinerary: 3 } as const;
const SITE_MESSAGES_PER_DAY = 1000;

let cached: { app: App; db: Firestore } | null = null;

// Read on use, not at import, so the local dev server can load app/.env first.
function firebase(): { app: App; db: Firestore } | null {
  if (cached) return cached;
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!raw) return null;
  const app = getApps()[0] ?? initializeApp({ credential: cert(JSON.parse(raw)) });
  cached = { app, db: getFirestore(app) };
  return cached;
}

export function isFirebaseConfigured(): boolean {
  return Boolean(process.env.FIREBASE_SERVICE_ACCOUNT);
}

export type UserContext = {
  userId: string;
  /** When they last typed their password, in seconds since 1970. */
  signedInAt: number;
};

/** The signed-in user behind a `Bearer <ID token>` header, or null. */
export async function authenticate(authorization: string | null): Promise<UserContext | null> {
  const fb = firebase();
  if (!fb) return null;
  const token = /^Bearer\s+(.+)$/i.exec(authorization ?? "")?.[1];
  if (!token) return null;
  try {
    // checkRevoked: a signed-out-everywhere / disabled user is refused.
    const decoded = await getAuth(fb.app).verifyIdToken(token, true);
    return { userId: decoded.uid, signedInAt: decoded.auth_time };
  } catch {
    return null;
  }
}

/** Today's date in Israel, yyyy-mm-dd: the day the daily limits reset on. */
function israelDay(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem" }).format(now);
}

/**
 * Counts one message / itinerary against today's allowance. Returns how many
 * are left after it, or "dailyLimit" / "siteLimit" when refused.
 * Runs in a transaction, so two requests at once can't both take the last one.
 */
export async function consumeUsage(
  user: UserContext,
  kind: "message" | "itinerary"
): Promise<number | "dailyLimit" | "siteLimit"> {
  const fb = firebase();
  if (!fb) throw new Error("Firebase is not configured");
  const dayRef = fb.db.collection("agentUsage").doc(israelDay());
  const userRef = dayRef.collection("users").doc(user.userId);
  const field = kind === "message" ? "messages" : "itineraries";
  const limit = LIMITS[kind];

  return fb.db.runTransaction(async (tx) => {
    const [daySnap, userSnap] = await Promise.all([tx.get(dayRef), tx.get(userRef)]);
    const used = Number(userSnap.get(field) ?? 0);
    if (used >= limit) return "dailyLimit" as const;
    if (kind === "message" && Number(daySnap.get("messages") ?? 0) >= SITE_MESSAGES_PER_DAY) {
      return "siteLimit" as const;
    }
    tx.set(userRef, { [field]: FieldValue.increment(1) }, { merge: true });
    if (kind === "message") tx.set(dayRef, { messages: FieldValue.increment(1) }, { merge: true });
    return limit - used - 1;
  });
}

const itinerariesOf = (db: Firestore, userId: string) =>
  db.collection("users").doc(userId).collection("itineraries");

/** Titles of the given itineraries that exist in the caller's account (anyone else's can't be named). */
export async function fetchItineraryTitles(
  user: UserContext,
  ids: string[]
): Promise<{ id: string; title: string }[]> {
  const fb = firebase();
  if (!fb || ids.length === 0) return [];
  const refs = ids
    .filter((id) => id && !id.includes("/"))
    .slice(0, 50)
    .map((id) => itinerariesOf(fb.db, user.userId).doc(id));
  if (refs.length === 0) return [];
  const snaps = await fb.db.getAll(...refs);
  return snaps.filter((s) => s.exists).map((s) => ({ id: s.id, title: String(s.get("title")) }));
}

export async function insertItinerary(user: UserContext, plan: ItineraryPlan): Promise<string> {
  const fb = firebase();
  if (!fb) throw new Error("Firebase is not configured");
  const ref = await itinerariesOf(fb.db, user.userId).add({
    title: plan.title.slice(0, 200),
    plan,
    createdAt: FieldValue.serverTimestamp(),
  });
  return ref.id;
}

/**
 * Deletes everything kept about the user: the profile with its favorites and
 * itineraries, the daily usage counters, and last the sign-in itself, so a
 * failure on the way leaves an account that can still ask again.
 */
export async function deleteAccount(user: UserContext): Promise<void> {
  const fb = firebase();
  if (!fb) throw new Error("Firebase is not configured");
  await fb.db.recursiveDelete(fb.db.collection("users").doc(user.userId));
  const days = await fb.db.collection("agentUsage").listDocuments();
  const writer = fb.db.bulkWriter();
  for (const day of days) void writer.delete(day.collection("users").doc(user.userId));
  await writer.close();
  await getAuth(fb.app).deleteUser(user.userId);
}
