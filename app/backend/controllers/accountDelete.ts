import { authenticate, deleteAccount, isFirebaseConfigured } from "../firebase";

/**
 * POST /api/account/delete: permanently deletes the caller's account and
 * everything stored under it. Only the signed-in user can delete, only
 * their own account (the id comes from the verified token, there is no body),
 * and only within RECENT_SIGN_IN_SECONDS of typing their password, so an
 * unlocked phone or a stolen long-lived session isn't enough.
 */

const RECENT_SIGN_IN_SECONDS = 5 * 60;

const json = (status: number, body: object) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });

export async function handleAccountDelete(request: Request): Promise<Response> {
  if (!isFirebaseConfigured()) return json(503, { error: "notConfigured" });
  const user = await authenticate(request.headers.get("authorization"));
  if (!user) return json(401, { error: "unauthenticated" });
  if (Date.now() / 1000 - user.signedInAt > RECENT_SIGN_IN_SECONDS) return json(403, { error: "recentLoginRequired" });
  try {
    await deleteAccount(user);
    return json(200, { deleted: true });
  } catch (error) {
    console.error("[account] delete failed", error);
    return json(500, { error: "unknown" });
  }
}
