import fs from "node:fs";
import path from "node:path";
import { applicationDefault, getApps, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { COLLECTIONS } from "@dny/shared";

/**
 * Exports all Firestore collections to a timestamped JSON backup file.
 *
 * Usage:
 *   GOOGLE_APPLICATION_CREDENTIALS=/path/to/key.json \
 *   FIREBASE_PROJECT_ID=dny-wine-hub \
 *   pnpm backup
 */

if (!process.env.GOOGLE_APPLICATION_CREDENTIALS) {
  console.error("Set GOOGLE_APPLICATION_CREDENTIALS to your Firebase service account JSON path.");
  process.exit(1);
}

const projectId = process.env.FIREBASE_PROJECT_ID ?? "dny-wine-hub";
if (getApps().length === 0) {
  initializeApp({ credential: applicationDefault(), projectId });
}

const db = getFirestore();

async function backup() {
  const output: Record<string, Record<string, unknown>> = {};
  const collectionNames = Object.values(COLLECTIONS);

  for (const name of collectionNames) {
    const snap = await db.collection(name).get();
    output[name] = {};
    for (const doc of snap.docs) {
      output[name][doc.id] = doc.data();
    }
    console.log(`Exported ${snap.size} docs from ${name}`);
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const outDir = path.resolve(process.cwd(), "backups");
  fs.mkdirSync(outDir, { recursive: true });
  const outFile = path.join(outDir, `dny-wine-hub-backup-${stamp}.json`);
  fs.writeFileSync(outFile, JSON.stringify(output, null, 2), "utf8");
  console.log(`\nBackup saved to: ${outFile}`);
}

backup().catch((err) => {
  console.error("Backup failed:", err);
  process.exit(1);
});
