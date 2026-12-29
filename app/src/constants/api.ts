import { Platform } from "react-native";

/**
 * Where the Vercel functions (app/api/) live:
 * - EXPO_PUBLIC_AGENT_API_URL when set (local dev: http://localhost:8787,
 *   served by `npm run agent:dev`);
 * - otherwise the website's own origin on web (Vercel serves the site and
 *   the functions together), and the live site from the native apps.
 */
export const API_URL =
  process.env.EXPO_PUBLIC_AGENT_API_URL ?? (Platform.OS === "web" ? "" : "https://pitaron-shetach.vercel.app");
