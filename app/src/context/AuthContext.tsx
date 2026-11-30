import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { onAuthStateChanged, type User } from "firebase/auth";
import { auth, isAccountsEnabled } from "@/lib/firebase";
import * as account from "@/services/account";
import type { Profile, RegisterInput } from "@/services/account";

type AuthStatus = "loading" | "signedOut" | "signedIn";

type AuthContextValue = {
  /** False when the app was built without the Firebase config: hide account UI. */
  enabled: boolean;
  status: AuthStatus;
  userId: string | null;
  email: string | null;
  profile: Profile | null;
  register: (input: RegisterInput) => Promise<void>;
  logIn: (email: string, password: string) => Promise<void>;
  logOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

/**
 * Who is signed in. Firebase keeps the session itself (persisted, and its
 * ID token refreshed automatically); this context mirrors it into React
 * state and loads the user's profile (first/last name) to go with it.
 *
 * The actual account operations live in services/account.ts.
 */
export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [status, setStatus] = useState<AuthStatus>(isAccountsEnabled ? "loading" : "signedOut");
  const [profile, setProfile] = useState<Profile | null>(null);

  const userId = user?.uid ?? null;

  useEffect(() => {
    if (!auth) return;
    // Fires once with the user restored from storage (or null), then on
    // every sign-in / sign-out.
    return onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setStatus(nextUser ? "signedIn" : "signedOut");
    });
  }, []);

  // Profile for the signed-in user. Until it arrives (or if the document is
  // somehow missing) the name saved on the auth user at sign-up stands in,
  // so the welcome message never flickers empty.
  useEffect(() => {
    if (!userId) {
      setProfile(null);
      return;
    }
    const [first = "", ...rest] = (user?.displayName ?? "").trim().split(/\s+/);
    if (first) setProfile({ firstName: first, lastName: rest.join(" ") });
    let cancelled = false;
    account
      .fetchProfile(userId)
      .then((loaded) => {
        if (!cancelled && loaded) setProfile(loaded);
      })
      .catch(() => {
        // Keep the metadata fallback; the profile is only cosmetic here.
      });
    return () => {
      cancelled = true;
    };
    // Re-run per user, not on every token refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  const register = useCallback(async (input: RegisterInput) => {
    await account.register(input);
  }, []);

  const logIn = useCallback(async (email: string, password: string) => {
    await account.logIn(email, password);
  }, []);

  const logOut = useCallback(async () => {
    await account.logOut();
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      enabled: isAccountsEnabled,
      status,
      userId,
      email: user?.email ?? null,
      profile,
      register,
      logIn,
      logOut,
    }),
    [status, userId, user?.email, profile, register, logIn, logOut]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within an AuthProvider");
  return ctx;
}
