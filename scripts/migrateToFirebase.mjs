/**
 * One-off move of Pitaron Shetach's users and their data from Supabase to Firebase.
 *
 * Runs from GitHub Actions (.github/workflows/migrate-to-firebase.yml), which can
 * reach both services. Reads straight from the Supabase Postgres database and writes
 * with the Firebase Admin SDK:
 *
 *   auth.users        → Firebase Authentication. Same uid, same email, and the same
 *                       bcrypt password hash, so everyone logs in with their old password.
 *   public.profiles   → users/{uid}                  { firstName, lastName, createdAt }
 *   public.favorites  → users/{uid}/favorites/{id}   { createdAt }
 *   public.itineraries→ users/{uid}/itineraries/{id} { title, plan, createdAt } (same id,
 *                       so saved links keep working)
 *
 * agent_usage is not moved: it only counts today's messages.
 * Safe to run again: Firestore writes overwrite, and users that already exist in
 * Firebase are reported and skipped by importUsers.
 *
 * Env: SUPABASE_DB_URL, FIREBASE_SERVICE_ACCOUNT (JSON), DRY_RUN=true to only count.
 */
import pg from "pg";
import { cert, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore, Timestamp } from "firebase-admin/firestore";

const dryRun = process.env.DRY_RUN === "true";
const db = new pg.Client({ connectionString: process.env.SUPABASE_DB_URL, ssl: { rejectUnauthorized: false } });
await db.connect();

const users = (await db.query(
  `select id, email, encrypted_password, email_confirmed_at, created_at, last_sign_in_at, raw_user_meta_data
     from auth.users where deleted_at is null`
)).rows;
const profiles = (await db.query(`select id, first_name, last_name, created_at from public.profiles`)).rows;
const favorites = (await db.query(`select user_id, campsite_id, created_at from public.favorites`)).rows;
const itineraries = (await db.query(`select id, user_id, title, plan, created_at from public.itineraries`).catch(() => ({ rows: [] }))).rows;
await db.end();

console.log(`Supabase: ${users.length} users, ${profiles.length} profiles, ${favorites.length} favorites, ${itineraries.length} itineraries`);
if (dryRun) {
  console.log("DRY_RUN: nothing written.");
  process.exit(0);
}

const app = initializeApp({ credential: cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)) });
const auth = getAuth(app);
const fs = getFirestore(app);
const ts = (d) => Timestamp.fromDate(new Date(d));
const profileOf = new Map(profiles.map((p) => [p.id, p]));

// 1. Accounts, with their bcrypt hashes (Supabase stores "$2a$10$…").
const records = users.map((u) => {
  const p = profileOf.get(u.id);
  const meta = u.raw_user_meta_data ?? {};
  const first = p?.first_name ?? meta.first_name ?? "";
  const last = p?.last_name ?? meta.last_name ?? "";
  return {
    uid: u.id,
    email: u.email ?? undefined,
    emailVerified: Boolean(u.email_confirmed_at),
    displayName: `${first} ${last}`.trim() || undefined,
    passwordHash: u.encrypted_password ? Buffer.from(u.encrypted_password) : undefined,
    metadata: {
      creationTime: new Date(u.created_at).toUTCString(),
      lastSignInTime: u.last_sign_in_at ? new Date(u.last_sign_in_at).toUTCString() : undefined,
    },
  };
});
let imported = 0;
for (let i = 0; i < records.length; i += 1000) {
  const batch = records.slice(i, i + 1000);
  const res = await auth.importUsers(batch, { hash: { algorithm: "BCRYPT" } });
  imported += res.successCount;
  for (const e of res.errors) console.log(`  user ${batch[e.index].email}: ${e.error.code} ${e.error.message}`);
}
console.log(`Firebase Auth: ${imported}/${records.length} imported`);

// 2. Firestore documents, in batches of up to 400 writes.
let writes = [];
let written = 0;
const flush = async () => {
  if (!writes.length) return;
  const b = fs.batch();
  for (const [ref, data] of writes) b.set(ref, data);
  await b.commit();
  written += writes.length;
  writes = [];
};
const put = async (ref, data) => {
  writes.push([ref, data]);
  if (writes.length >= 400) await flush();
};

for (const u of users) {
  const p = profileOf.get(u.id);
  const meta = u.raw_user_meta_data ?? {};
  const clip = (v) => String(v || "-").trim().slice(0, 50) || "-";
  await put(fs.doc(`users/${u.id}`), {
    firstName: clip(p?.first_name ?? meta.first_name),
    lastName: clip(p?.last_name ?? meta.last_name),
    createdAt: ts(p?.created_at ?? u.created_at),
  });
}
for (const f of favorites) {
  await put(fs.doc(`users/${f.user_id}/favorites/${f.campsite_id}`), { createdAt: ts(f.created_at) });
}
for (const it of itineraries) {
  await put(fs.doc(`users/${it.user_id}/itineraries/${it.id}`), {
    title: it.title,
    plan: it.plan,
    createdAt: ts(it.created_at),
  });
}
await flush();
console.log(`Firestore: ${written} documents written`);
