import { collection, deleteDoc, doc, getDoc, getDocs, orderBy, query, type Timestamp } from "firebase/firestore";
import { auth, db } from "@/lib/firebase";
import type { Itinerary, ItineraryPlan } from "@/types/itinerary";

/**
 * The signed-in user's saved itineraries, `users/{uid}/itineraries/{id}`
 * in Firestore. The travel agent creates them (server side); the app reads
 * and deletes them here directly. The security rules limit every read and
 * delete to the user's own documents.
 */

function context() {
  if (!db || !auth) throw new Error("Firebase is not configured");
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error("Not signed in");
  return { db, uid };
}

type Data = { title: string; plan: ItineraryPlan; createdAt?: Timestamp | string };

const toItinerary = (id: string, data: Data): Itinerary => ({
  id,
  title: data.title,
  plan: data.plan,
  createdAt:
    typeof data.createdAt === "string"
      ? data.createdAt
      : (data.createdAt?.toDate() ?? new Date()).toISOString(),
});

export async function fetchItineraries(): Promise<Itinerary[]> {
  const { db: firestore, uid } = context();
  const snap = await getDocs(
    query(collection(firestore, "users", uid, "itineraries"), orderBy("createdAt", "desc"))
  );
  return snap.docs.map((d) => toItinerary(d.id, d.data() as Data));
}

/** null when it doesn't exist or isn't the user's. */
export async function fetchItinerary(id: string): Promise<Itinerary | null> {
  // An id with a slash can't name a document; treat it as "not found".
  if (!id || id.includes("/")) return null;
  const { db: firestore, uid } = context();
  const snap = await getDoc(doc(firestore, "users", uid, "itineraries", id));
  return snap.exists() ? toItinerary(snap.id, snap.data() as Data) : null;
}

export async function deleteItinerary(id: string): Promise<void> {
  const { db: firestore, uid } = context();
  await deleteDoc(doc(firestore, "users", uid, "itineraries", id));
}
