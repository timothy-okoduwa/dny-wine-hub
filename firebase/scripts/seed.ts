import { initializeApp, applicationDefault, getApps } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { COLLECTIONS, SETTINGS_DOC_ID, nairaToKobo } from "@dny/shared";

/**
 * Seeds the Firebase project (or local emulator) with:
 * - Owner account (required bootstrap) + optional dev cashier account
 * - Default shop settings (80mm paper width, editable later in Settings)
 * - Two tills (T1, T2)
 * - Realistic Nigerian wine & drinks supermarket catalog + owner-only costs
 *
 * Usage:
 *   Emulator:  pnpm seed:emulator   (requires emulators running on 9099/8080)
 *   Real prod: GOOGLE_APPLICATION_CREDENTIALS=/path/to/key.json FIREBASE_PROJECT_ID=... pnpm seed:prod
 */

const isEmulator = process.argv.includes("--emulator");

if (isEmulator) {
  process.env.FIREBASE_AUTH_EMULATOR_HOST ??= "127.0.0.1:9099";
  process.env.FIRESTORE_EMULATOR_HOST ??= "127.0.0.1:8080";
} else if (!process.env.GOOGLE_APPLICATION_CREDENTIALS) {
  console.error(
    "Refusing to seed a live project without GOOGLE_APPLICATION_CREDENTIALS.\n" +
      "Pass --emulator to seed the local Firebase emulators."
  );
  process.exit(1);
}

const projectId =
  process.env.FIREBASE_PROJECT_ID ??
  process.env.GCLOUD_PROJECT ??
  "dny-wine-hub";

if (getApps().length === 0) {
  initializeApp(
    isEmulator
      ? { projectId }
      : { credential: applicationDefault(), projectId }
  );
}

const auth = getAuth();
const db = getFirestore();

const OWNER_EMAIL = process.env.SEED_OWNER_EMAIL ?? "owner@dnywinehub.local";
const OWNER_PASSWORD = process.env.SEED_OWNER_PASSWORD ?? "OwnerPass123!";
const OWNER_NAME = process.env.SEED_OWNER_NAME ?? "Shop Owner";

const CASHIER_EMAIL = process.env.SEED_CASHIER_EMAIL ?? "cashier@dnywinehub.local";
const CASHIER_PASSWORD = process.env.SEED_CASHIER_PASSWORD ?? "CashierPass123!";
const CASHIER_NAME = process.env.SEED_CASHIER_NAME ?? "Till Cashier";

async function ensureUser(params: {
  email: string;
  password: string;
  name: string;
  role: "owner" | "cashier";
}): Promise<string> {
  let uid: string;
  try {
    const existing = await auth.getUserByEmail(params.email);
    uid = existing.uid;
    console.log(`Auth user already exists: ${params.email} (${uid})`);
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code;
    if (code === "auth/user-not-found") {
      const created = await auth.createUser({
        email: params.email,
        password: params.password,
        displayName: params.name,
        emailVerified: true,
      });
      uid = created.uid;
      console.log(`Created auth user: ${params.email} (${uid})`);
    } else {
      throw err;
    }
  }

  await db
    .collection(COLLECTIONS.users)
    .doc(uid)
    .set(
      {
        name: params.name,
        email: params.email,
        role: params.role,
        active: true,
        updatedAt: FieldValue.serverTimestamp(),
        createdAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );

  return uid;
}

interface SeedProduct {
  id: string;
  name: string;
  category: string;
  size: string;
  barcode: string;
  sellNaira: number;
  costNaira: number;
  stock: number;
  lowStockAt: number;
  packs: Array<{ name: string; barcode: string; units: number; priceNaira: number }>;
}

const SAMPLE_PRODUCTS: SeedProduct[] = [
  {
    id: "prod-four-cousins-red",
    name: "Four Cousins Sweet Red",
    category: "Red Wine",
    size: "750ml",
    barcode: "6001506900010",
    sellNaira: 9500,
    costNaira: 7600,
    stock: 36,
    lowStockAt: 6,
    packs: [{ name: "Case (6)", barcode: "6001506900065", units: 6, priceNaira: 55000 }],
  },
  {
    id: "prod-carlo-rossi-red",
    name: "Carlo Rossi Sweet Red",
    category: "Red Wine",
    size: "750ml",
    barcode: "085000015117",
    sellNaira: 11000,
    costNaira: 8800,
    stock: 24,
    lowStockAt: 6,
    packs: [{ name: "Case (6)", barcode: "085000015162", units: 6, priceNaira: 64000 }],
  },
  {
    id: "prod-casillero-cabernet",
    name: "Casillero del Diablo Cabernet",
    category: "Red Wine",
    size: "750ml",
    barcode: "7804320740018",
    sellNaira: 14500,
    costNaira: 11800,
    stock: 18,
    lowStockAt: 6,
    packs: [],
  },
  {
    id: "prod-hennessy-vs",
    name: "Hennessy VS Cognac",
    category: "Spirits",
    size: "700ml",
    barcode: "3245990250111",
    sellNaira: 52000,
    costNaira: 45500,
    stock: 10,
    lowStockAt: 3,
    packs: [],
  },
  {
    id: "prod-jameson-irish",
    name: "Jameson Irish Whiskey",
    category: "Spirits",
    size: "700ml",
    barcode: "5011007003005",
    sellNaira: 24500,
    costNaira: 20500,
    stock: 14,
    lowStockAt: 4,
    packs: [],
  },
  {
    id: "prod-moet-brut",
    name: "Moët & Chandon Brut Imperial",
    category: "Champagne",
    size: "750ml",
    barcode: "3185370001233",
    sellNaira: 85000,
    costNaira: 74000,
    stock: 5,
    lowStockAt: 2,
    packs: [],
  },
  {
    id: "prod-martini-rose",
    name: "Martini Rosé Sparkling",
    category: "Champagne",
    size: "750ml",
    barcode: "8000570541010",
    sellNaira: 15500,
    costNaira: 12600,
    stock: 12,
    lowStockAt: 4,
    packs: [],
  },
  {
    id: "prod-heineken-bottle",
    name: "Heineken Lager Bottle",
    category: "Beer",
    size: "600ml",
    barcode: "5410228141020",
    sellNaira: 1200,
    costNaira: 900,
    stock: 96,
    lowStockAt: 24,
    packs: [{ name: "Crate (12)", barcode: "5410228141129", units: 12, priceNaira: 13800 }],
  },
  {
    id: "prod-guinness-stout",
    name: "Guinness Foreign Extra Stout",
    category: "Beer",
    size: "600ml",
    barcode: "5011013100112",
    sellNaira: 1300,
    costNaira: 1000,
    stock: 72,
    lowStockAt: 24,
    packs: [{ name: "Crate (12)", barcode: "5011013100228", units: 12, priceNaira: 15000 }],
  },
  {
    id: "prod-chivita-active",
    name: "Chivita Active Juice",
    category: "Soft Drinks",
    size: "1L",
    barcode: "6151100080015",
    sellNaira: 1800,
    costNaira: 1400,
    stock: 40,
    lowStockAt: 10,
    packs: [{ name: "Pack (10)", barcode: "6151100080107", units: 10, priceNaira: 17000 }],
  },
  {
    id: "prod-ice-bag",
    name: "Ice Cube Bag",
    category: "Mixers & Ice",
    size: "2kg",
    barcode: "",
    sellNaira: 1000,
    costNaira: 500,
    stock: 4,
    lowStockAt: 10,
    packs: [],
  },
  {
    id: "prod-gift-bag",
    name: "Wine Gift Bag",
    category: "Accessories",
    size: "Single",
    barcode: "",
    sellNaira: 2000,
    costNaira: 1100,
    stock: 0,
    lowStockAt: 5,
    packs: [],
  },
];

async function seed() {
  console.log(`Seeding ${isEmulator ? "LOCAL EMULATOR" : "LIVE FIREBASE"} project: ${projectId}`);

  const ownerUid = await ensureUser({
    email: OWNER_EMAIL,
    password: OWNER_PASSWORD,
    name: OWNER_NAME,
    role: "owner",
  });

  if (isEmulator) {
    await ensureUser({
      email: CASHIER_EMAIL,
      password: CASHIER_PASSWORD,
      name: CASHIER_NAME,
      role: "cashier",
    });
  }

  // Shop settings
  await db
    .collection(COLLECTIONS.settings)
    .doc(SETTINGS_DOC_ID)
    .set(
      {
        shopName: "DNY Wine Hub",
        address: "Lagos, Nigeria",
        phone: "+234 800 000 0000",
        receiptFooter: "Thank you for your patronage! Please drink responsibly.",
        paperWidth: "80mm",
        updatedAt: FieldValue.serverTimestamp(),
        updatedBy: ownerUid,
      },
      { merge: true }
    );

  // Tills (multiple tills from day one)
  const tillsBatch = db.batch();
  for (const till of [
    { id: "T1", label: "Front Counter Till 1" },
    { id: "T2", label: "Front Counter Till 2" },
  ]) {
    tillsBatch.set(
      db.collection(COLLECTIONS.tills).doc(till.id),
      {
        label: till.label,
        active: true,
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
  }
  await tillsBatch.commit();

  // Sample products (emulator only by default so prod doesn't get demo catalog)
  if (isEmulator || process.argv.includes("--with-products")) {
    const batch = db.batch();
    for (const p of SAMPLE_PRODUCTS) {
      batch.set(
        db.collection(COLLECTIONS.products).doc(p.id),
        {
          name: p.name,
          category: p.category,
          size: p.size,
          barcode: p.barcode,
          sellPrice: nairaToKobo(p.sellNaira),
          stock: p.stock,
          lowStockAt: p.lowStockAt,
          packs: p.packs.map((pk) => ({
            name: pk.name,
            barcode: pk.barcode,
            units: pk.units,
            price: nairaToKobo(pk.priceNaira),
          })),
          active: true,
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );

      batch.set(
        db.collection(COLLECTIONS.productCosts).doc(p.id),
        {
          productId: p.id,
          costPrice: nairaToKobo(p.costNaira),
          updatedAt: FieldValue.serverTimestamp(),
          updatedBy: ownerUid,
        },
        { merge: true }
      );
    }
    await batch.commit();
    console.log(`Seeded ${SAMPLE_PRODUCTS.length} products and owner-only cost records.`);
  }

  console.log("Seed completed successfully.");
}

seed().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
