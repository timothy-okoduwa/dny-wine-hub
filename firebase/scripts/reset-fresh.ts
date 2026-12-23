import { applicationDefault, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { COLLECTIONS } from "@dny/shared";

/**
 * One-off live database reset for going fresh into production/testing:
 * - Keeps ONLY the owner auth account (owner@dnywinehub.com) and its users/{uid} doc.
 * - Keeps settings/shop and tills/T1.
 * - Deletes all other auth users, users docs, products, productCosts, sales,
 *   stockMovements, dailySummaries, shifts, and extra tills.
 */

if (!process.env.GOOGLE_APPLICATION_CREDENTIALS) {
  console.error("Set GOOGLE_APPLICATION_CREDENTIALS first.");
  process.exit(1);
}

const projectId = process.env.FIREBASE_PROJECT_ID ?? "dny-wine-hub";
const KEEP_OWNER_EMAIL = (process.env.KEEP_OWNER_EMAIL ?? "owner@dnywinehub.com").toLowerCase();

if (getApps().length === 0) {
  initializeApp({ credential: applicationDefault(), projectId });
}

const auth = getAuth();
const db = getFirestore();

async function deleteCollection(name: string): Promise<number> {
  const snap = await db.collection(name).get();
  if (snap.empty) return 0;
  let deleted = 0;
  let batch = db.batch();
  let ops = 0;
  for (const doc of snap.docs) {
    batch.delete(doc.ref);
    ops++;
    deleted++;
    if (ops === 400) {
      await batch.commit();
      batch = db.batch();
      ops = 0;
    }
  }
  if (ops > 0) await batch.commit();
  return deleted;
}

async function run() {
  console.log(`Resetting LIVE Firebase project: ${projectId}`);
  const owner = await auth.getUserByEmail(KEEP_OWNER_EMAIL);
  console.log(`Keeping owner: ${owner.email} (${owner.uid})`);

  // 1. Delete all other Auth users
  let pageToken: string | undefined;
  let deletedAuth = 0;
  do {
    const list = await auth.listUsers(1000, pageToken);
    for (const u of list.users) {
      if (u.uid !== owner.uid) {
        await auth.deleteUser(u.uid);
        deletedAuth++;
        console.log(`Deleted Auth user: ${u.email ?? u.uid}`);
      }
    }
    pageToken = list.pageToken;
  } while (pageToken);

  // 2. Delete all other users/{uid} docs
  const usersSnap = await db.collection(COLLECTIONS.users).get();
  let deletedUserDocs = 0;
  for (const doc of usersSnap.docs) {
    if (doc.id !== owner.uid) {
      await doc.ref.delete();
      deletedUserDocs++;
    }
  }

  // 3. Wipe dummy catalog, sales, costs, movements, summaries, shifts
  const toWipe = [
    COLLECTIONS.sales,
    COLLECTIONS.stockMovements,
    COLLECTIONS.dailySummaries,
    COLLECTIONS.shifts,
    COLLECTIONS.productCosts,
    COLLECTIONS.products,
  ];
  for (const col of toWipe) {
    const count = await deleteCollection(col);
    console.log(`Deleted ${count} docs from ${col}`);
  }

  // 4. Keep only T1 in tills (remove T2 if present)
  const tillsSnap = await db.collection(COLLECTIONS.tills).get();
  for (const doc of tillsSnap.docs) {
    if (doc.id !== "T1") {
      await doc.ref.delete();
      console.log(`Deleted till: ${doc.id}`);
    }
  }

  console.log(
    `\nFresh reset complete! Deleted ${deletedAuth} Auth user(s), ${deletedUserDocs} user profile(s), and all dummy products/sales/shifts/summaries.`
  );
  console.log(`Remaining account: ${owner.email} (${owner.uid})`);
}

run().catch((err) => {
  console.error("Reset failed:", err);
  process.exit(1);
});
