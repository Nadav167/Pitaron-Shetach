import { Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { getApp, getApps, initializeApp, type FirebaseApp } from "firebase/app";
import * as firebaseAuth from "firebase/auth";
import { getFirestore, type Firestore } from "firebase/firestore";

/**
 * The app's Firebase client, used for accounts (Firebase Authentication)
 * and each user's data in Firestore (profile, favorites, itineraries).
 * Campsite data does NOT come from here; it ships inside the app.
 *
 * The web config values are public by design: what a signed-in user may
 * read or change is enforced by the Firestore security rules
 * (firebase/firestore.rules). The service-account key must never be put
 * here; only the serverless agent uses it (backend/firebaseAdmin.ts).
 *
 * Configured from app/.env (see .env.example). When the values are missing,
 * `auth` and `db` are null and the account features hide themselves, so the
 * rest of the app keeps working without a backend.
 */

const config = {
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID,
  appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID,
};

export const isAccountsEnabled = Boolean(config.apiKey && config.projectId);

function init(): { app: FirebaseApp; auth: firebaseAuth.Auth; db: Firestore } | null {
  if (!isAccountsEnabled) return null;
  if (getApps().length) {
    const app = getApp();
    return { app, auth: firebaseAuth.getAuth(app), db: getFirestore(app) };
  }
  const app = initializeApp(config);
  // Keeps the user signed in across app restarts / page reloads: browser
  // storage on web, AsyncStorage on iOS/Android. getReactNativePersistence
  // only exists in the React Native build of firebase/auth, hence the cast.
  const auth =
    Platform.OS === "web"
      ? firebaseAuth.initializeAuth(app, { persistence: firebaseAuth.browserLocalPersistence })
      : firebaseAuth.initializeAuth(app, {
          persistence: (
            firebaseAuth as unknown as {
              getReactNativePersistence: (storage: typeof AsyncStorage) => firebaseAuth.Persistence;
            }
          ).getReactNativePersistence(AsyncStorage),
        });
  return { app, auth, db: getFirestore(app) };
}

const firebase = init();

export const auth = firebase?.auth ?? null;
export const db = firebase?.db ?? null;
