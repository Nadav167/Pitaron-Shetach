import { collection, deleteDoc, doc, getDocs, serverTimestamp, writeBatch } from "firebase/firestore";
import { db } from "@/lib/firebase";

/**
 * A signed-in user's saved campsites, stored in Firestore as
 * `users/{uid}/favorites/{campsiteId}` (one document per campsite). The
 * security rules (firebase/firestore.rules) limit every read and write to
 * the signed-in user's own documents, so the user id here only says where
 * to look; it can't be used to reach anyone else's.
 */

function firestore() {
  if (!db) throw new Error("Firebase is not configured");
  return db;
}

const favoritesOf = (userId: string) => collection(firestore(), "users", userId, "favorites");

export async function fetchFavoriteIds(userId: string): Promise<string[]> {
  const snap = await getDocs(favoritesOf(userId));
  return snap.docs.map((d) => d.id);
}

export async function addFavorites(userId: string, campsiteIds: string[]): Promise<void> {
  if (campsiteIds.length === 0) return;
  // The campsite id is the document id, so re-adding one that is already
  // saved (e.g. when guest favorites are merged on login) just overwrites it.
  const batch = writeBatch(firestore());
  for (const campsiteId of campsiteIds) {
    batch.set(doc(favoritesOf(userId), campsiteId), { createdAt: serverTimestamp() });
  }
  await batch.commit();
}

export async function removeFavorite(userId: string, campsiteId: string): Promise<void> {
  await deleteDoc(doc(favoritesOf(userId), campsiteId));
}
