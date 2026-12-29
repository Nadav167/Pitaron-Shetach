import {
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  reauthenticateWithCredential,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
  type User,
} from "firebase/auth";
import { doc, getDoc, serverTimestamp, setDoc } from "firebase/firestore";
import { API_URL } from "@/constants/api";
import { auth, db } from "@/lib/firebase";
import { removeKey } from "@/lib/storage";

/**
 * Account business logic: register, log in, log out and read the user's
 * profile, on top of Firebase Authentication + the `users/{uid}` document
 * in Firestore. Screens and contexts call these functions; nothing outside
 * this file talks to Firebase Auth directly (except AuthContext
 * subscribing to sign-in changes).
 *
 * Errors are thrown as AccountError with a stable `code` that the UI maps
 * to a translated message (`auth.error.<code>` in the i18n files), so no
 * raw English server message ever reaches a Hebrew screen.
 */

export type Profile = { firstName: string; lastName: string };

export type RegisterInput = {
  firstName: string;
  lastName: string;
  email: string;
  password: string;
};

export type AccountErrorCode =
  | "notConfigured"
  | "missingFields"
  | "invalidEmail"
  | "weakPassword"
  | "emailTaken"
  | "invalidCredentials"
  | "emailNotConfirmed"
  | "rateLimited"
  | "network"
  | "unknown";

export class AccountError extends Error {
  code: AccountErrorCode;
  constructor(code: AccountErrorCode, message?: string) {
    super(message ?? code);
    this.name = "AccountError";
    this.code = code;
  }
}

/** Firebase Authentication's own minimum password length. */
export const MIN_PASSWORD_LENGTH = 6;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function services() {
  if (!auth || !db) throw new AccountError("notConfigured");
  return { auth, db };
}

/** Translates a Firebase error (`code` like "auth/email-already-in-use") into one of our codes. */
export function toAccountError(error: unknown): AccountError {
  if (error instanceof AccountError) return error;
  const { code = "", message = "" } = (error ?? {}) as { code?: string; message?: string };
  switch (code) {
    case "auth/email-already-in-use":
      return new AccountError("emailTaken", message);
    case "auth/invalid-credential":
    case "auth/invalid-login-credentials":
    case "auth/wrong-password":
    case "auth/user-not-found":
    case "auth/user-disabled":
      return new AccountError("invalidCredentials", message);
    case "auth/weak-password":
      return new AccountError("weakPassword", message);
    case "auth/invalid-email":
    case "auth/missing-email":
      return new AccountError("invalidEmail", message);
    case "auth/too-many-requests":
      return new AccountError("rateLimited", message);
    case "auth/network-request-failed":
    case "unavailable":
      return new AccountError("network", message);
    default:
      return new AccountError("unknown", message);
  }
}

/** Checks the register form before anything is sent. Throws AccountError. */
export function validateRegistration(input: RegisterInput): RegisterInput {
  const clean = {
    firstName: input.firstName.trim(),
    lastName: input.lastName.trim(),
    email: input.email.trim().toLowerCase(),
    password: input.password,
  };
  if (!clean.firstName || !clean.lastName || !clean.email || !clean.password) {
    throw new AccountError("missingFields");
  }
  if (!EMAIL_PATTERN.test(clean.email)) throw new AccountError("invalidEmail");
  if (clean.password.length < MIN_PASSWORD_LENGTH) throw new AccountError("weakPassword");
  return clean;
}

/**
 * Creates the account and signs the user in (Firebase signs a new account
 * in straight away; there is no email confirmation step). The name is kept
 * twice: as the auth user's displayName, so the welcome message never waits
 * for Firestore, and in the `users/{uid}` profile document.
 */
export async function register(input: RegisterInput): Promise<User> {
  const clean = validateRegistration(input);
  const s = services();
  try {
    const { user } = await createUserWithEmailAndPassword(s.auth, clean.email, clean.password);
    await updateProfile(user, { displayName: `${clean.firstName} ${clean.lastName}` });
    await setDoc(doc(s.db, "users", user.uid), {
      firstName: clean.firstName,
      lastName: clean.lastName,
      createdAt: serverTimestamp(),
    });
    return user;
  } catch (error) {
    throw toAccountError(error);
  }
}

export async function logIn(email: string, password: string): Promise<User> {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail || !password) throw new AccountError("missingFields");
  try {
    const { user } = await signInWithEmailAndPassword(services().auth, cleanEmail, password);
    return user;
  } catch (error) {
    throw toAccountError(error);
  }
}

/** Logs out on this device. Firebase clears the local session even without a connection. */
export async function logOut(): Promise<void> {
  await signOut(services().auth);
}

export async function fetchProfile(userId: string): Promise<Profile | null> {
  try {
    const snap = await getDoc(doc(services().db, "users", userId));
    const data = snap.data();
    return data ? { firstName: String(data.firstName ?? ""), lastName: String(data.lastName ?? "") } : null;
  } catch (error) {
    throw toAccountError(error);
  }
}

/**
 * Permanently deletes the signed-in user's account and data. Asks Firebase
 * to check the password again first (the server insists on a sign-in from
 * the last few minutes), then the server deletes everything, because the
 * security rules don't let the app itself remove the profile.
 */
export async function deleteAccount(password: string): Promise<void> {
  const user = services().auth.currentUser;
  if (!user?.email) throw new AccountError("unknown");
  if (!password) throw new AccountError("missingFields");
  let token: string;
  try {
    await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, password));
    token = await user.getIdToken(true);
  } catch (error) {
    throw toAccountError(error);
  }
  let res: Response;
  try {
    res = await fetch(`${API_URL}/api/account/delete`, { method: "POST", headers: { Authorization: `Bearer ${token}` } });
  } catch {
    throw new AccountError("network");
  }
  const body = (await res.json().catch(() => null)) as { deleted?: boolean } | null;
  if (!res.ok || !body?.deleted) throw new AccountError("unknown");
  removeKey(`agentChat:${user.uid}`);
  await signOut(services().auth);
}
