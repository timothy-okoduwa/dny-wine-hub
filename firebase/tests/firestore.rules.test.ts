import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import {
  deleteDoc,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  increment,
  serverTimestamp,
  Timestamp,
} from "firebase/firestore";
import { afterAll, beforeAll, beforeEach, describe, it } from "vitest";

const PROJECT_ID = "dny-wine-hub-rules-test";
const OWNER_UID = "owner-1";
const CASHIER_UID = "cashier-1";
const OTHER_CASHIER_UID = "cashier-2";
const DISABLED_UID = "disabled-1";

let testEnv: RulesTestEnvironment;

beforeAll(async () => {
  const rules = readFileSync(resolve(process.cwd(), "firestore.rules"), "utf8");
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules,
      host: "127.0.0.1",
      port: 8080,
    },
  });
});

afterAll(async () => {
  await testEnv?.cleanup();
});

beforeEach(async () => {
  await testEnv.clearFirestore();
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const now = Timestamp.now();
    await setDoc(doc(db, "users", OWNER_UID), {
      name: "Owner",
      role: "owner",
      active: true,
      createdAt: now,
      updatedAt: now,
    });
    await setDoc(doc(db, "users", CASHIER_UID), {
      name: "Cashier One",
      role: "cashier",
      active: true,
      createdAt: now,
      updatedAt: now,
    });
    await setDoc(doc(db, "users", OTHER_CASHIER_UID), {
      name: "Cashier Two",
      role: "cashier",
      active: true,
      createdAt: now,
      updatedAt: now,
    });
    await setDoc(doc(db, "users", DISABLED_UID), {
      name: "Former Staff",
      role: "cashier",
      active: false,
      createdAt: now,
      updatedAt: now,
    });
    await setDoc(doc(db, "products", "p1"), {
      name: "Four Cousins Sweet Red",
      category: "Red Wine",
      size: "750ml",
      barcode: "6001506900010",
      sellPrice: 950000,
      stock: 20,
      lowStockAt: 6,
      packs: [],
      active: true,
      createdAt: now,
      updatedAt: now,
    });
    await setDoc(doc(db, "productCosts", "p1"), {
      productId: "p1",
      costPrice: 760000,
      updatedBy: OWNER_UID,
      updatedAt: now,
    });
    await setDoc(doc(db, "sales", "s1"), {
      receiptNo: "T1-000001",
      tillId: "T1",
      dayKey: "2026-12-22",
      items: [{ productId: "p1", name: "Four Cousins", qty: 1, units: 1, price: 950000, lineTotal: 950000 }],
      subtotal: 950000,
      discount: 0,
      total: 950000,
      payments: [{ method: "cash", amount: 1000000 }],
      change: 50000,
      cashierId: CASHIER_UID,
      cashierName: "Cashier One",
      shiftId: "shift-1",
      createdAt: now,
      status: "completed",
      hasOutOfStockItem: false,
    });
    await setDoc(doc(db, "shifts", "shift-1"), {
      tillId: "T1",
      cashierId: CASHIER_UID,
      cashierName: "Cashier One",
      openingCash: 1000000,
      openedAt: now,
      status: "open",
    });
    await setDoc(doc(db, "dailySummaries", "2026-12-22"), {
      dayKey: "2026-12-22",
      total: 950000,
      count: 1,
      byPaymentMethod: { cash: 950000, transfer: 0, card: 0 },
      byProduct: {},
      byCashier: {},
    });
    await setDoc(doc(db, "settings", "shop"), {
      shopName: "DNY Wine Hub",
      paperWidth: "80mm",
    });
  });
});

describe("Firestore security rules", () => {
  it("blocks unauthenticated users everywhere", async () => {
    const db = testEnv.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(db, "products", "p1")));
    await assertFails(getDoc(doc(db, "settings", "shop")));
    await assertFails(getDoc(doc(db, "sales", "s1")));
  });

  it("blocks disabled staff from accessing store data", async () => {
    const db = testEnv.authenticatedContext(DISABLED_UID).firestore();
    // Can read only their own user doc so UI can explain account is disabled
    await assertSucceeds(getDoc(doc(db, "users", DISABLED_UID)));
    // Blocked from everything else
    await assertFails(getDoc(doc(db, "products", "p1")));
    await assertFails(getDoc(doc(db, "settings", "shop")));
    await assertFails(getDoc(doc(db, "sales", "s1")));
    await assertFails(
      setDoc(doc(db, "sales", "s-bad"), {
        cashierId: DISABLED_UID,
        status: "completed",
        total: 100,
        discount: 0,
        change: 0,
        items: [{ qty: 1 }],
        payments: [{ method: "cash", amount: 100 }],
      })
    );
  });

  it("blocks cashiers from reading or writing productCosts", async () => {
    const cashierDb = testEnv.authenticatedContext(CASHIER_UID).firestore();
    const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore();

    await assertFails(getDoc(doc(cashierDb, "productCosts", "p1")));
    await assertFails(setDoc(doc(cashierDb, "productCosts", "p1"), { costPrice: 100 }));
    await assertSucceeds(getDoc(doc(ownerDb, "productCosts", "p1")));
  });

  it("lets cashiers decrement stock and updatedAt only, not edit prices or delete products", async () => {
    const cashierDb = testEnv.authenticatedContext(CASHIER_UID).firestore();

    await assertSucceeds(
      updateDoc(doc(cashierDb, "products", "p1"), {
        stock: increment(-1),
        updatedAt: serverTimestamp(),
      })
    );

    await assertFails(
      updateDoc(doc(cashierDb, "products", "p1"), {
        sellPrice: 100,
        updatedAt: serverTimestamp(),
      })
    );

    await assertFails(deleteDoc(doc(cashierDb, "products", "p1")));
  });

  it("lets cashiers create sales, sale stockMovements, and update dailySummaries", async () => {
    const cashierDb = testEnv.authenticatedContext(CASHIER_UID).firestore();

    await assertSucceeds(
      setDoc(doc(cashierDb, "sales", "s2"), {
        receiptNo: "T1-000002",
        tillId: "T1",
        dayKey: "2026-12-22",
        items: [{ productId: "p1", name: "Four Cousins", qty: 1, units: 1, price: 950000, lineTotal: 950000 }],
        subtotal: 950000,
        discount: 0,
        total: 950000,
        payments: [{ method: "transfer", amount: 950000 }],
        change: 0,
        cashierId: CASHIER_UID,
        cashierName: "Cashier One",
        shiftId: "shift-1",
        createdAt: serverTimestamp(),
        status: "completed",
        hasOutOfStockItem: false,
      })
    );

    await assertSucceeds(
      setDoc(doc(cashierDb, "stockMovements", "m1"), {
        productId: "p1",
        change: -1,
        reason: "sale",
        by: CASHIER_UID,
        at: serverTimestamp(),
        saleId: "s2",
      })
    );

    // Cashier CAN record a positive restock movement
    await assertSucceeds(
      setDoc(doc(cashierDb, "stockMovements", "m-restock"), {
        productId: "p1",
        change: 10,
        reason: "restock",
        by: CASHIER_UID,
        at: serverTimestamp(),
      })
    );

    // Cashier CANNOT forge a correction movement
    await assertFails(
      setDoc(doc(cashierDb, "stockMovements", "m-bad"), {
        productId: "p1",
        change: 10,
        reason: "correction",
        by: CASHIER_UID,
        at: serverTimestamp(),
      })
    );

    await assertSucceeds(
      updateDoc(doc(cashierDb, "dailySummaries", "2026-12-22"), {
        total: increment(950000),
        count: increment(1),
      })
    );
  });

  it("makes sales immutable except owner void, and blocks deleting sales", async () => {
    const cashierDb = testEnv.authenticatedContext(CASHIER_UID).firestore();
    const otherCashierDb = testEnv.authenticatedContext(OTHER_CASHIER_UID).firestore();
    const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore();

    // Other cashier cannot read cashier-1's sale
    await assertFails(getDoc(doc(otherCashierDb, "sales", "s1")));
    // Cashier cannot void or delete
    await assertFails(updateDoc(doc(cashierDb, "sales", "s1"), { status: "void", voidedBy: CASHIER_UID }));
    await assertFails(deleteDoc(doc(cashierDb, "sales", "s1")));

    // Owner cannot alter sale totals or delete
    await assertFails(updateDoc(doc(ownerDb, "sales", "s1"), { total: 100 }));
    await assertFails(deleteDoc(doc(ownerDb, "sales", "s1")));

    // Owner CAN void a completed sale
    await assertSucceeds(
      updateDoc(doc(ownerDb, "sales", "s1"), {
        status: "void",
        voidedBy: OWNER_UID,
        voidedAt: serverTimestamp(),
        voidReason: "Customer returned bottle",
      })
    );

    // Cannot void an already voided sale
    await assertFails(
      updateDoc(doc(ownerDb, "sales", "s1"), {
        status: "void",
        voidedBy: OWNER_UID,
        voidedAt: serverTimestamp(),
        voidReason: "Duplicate void",
      })
    );
  });

  it("allows cashiers to close only their own open shift", async () => {
    const cashierDb = testEnv.authenticatedContext(CASHIER_UID).firestore();
    const otherCashierDb = testEnv.authenticatedContext(OTHER_CASHIER_UID).firestore();

    await assertFails(
      updateDoc(doc(otherCashierDb, "shifts", "shift-1"), {
        status: "closed",
        countedCash: 1000000,
      })
    );

    // Cannot alter openingCash
    await assertFails(
      updateDoc(doc(cashierDb, "shifts", "shift-1"), {
        openingCash: 500000,
      })
    );

    await assertSucceeds(
      updateDoc(doc(cashierDb, "shifts", "shift-1"), {
        status: "closed",
        expectedCash: 1950000,
        countedCash: 1950000,
        difference: 0,
        closedAt: serverTimestamp(),
      })
    );
  });

  it("blocks cashiers from modifying settings", async () => {
    const cashierDb = testEnv.authenticatedContext(CASHIER_UID).firestore();
    const ownerDb = testEnv.authenticatedContext(OWNER_UID).firestore();

    await assertFails(updateDoc(doc(cashierDb, "settings", "shop"), { shopName: "Hacked" }));
    await assertSucceeds(updateDoc(doc(ownerDb, "settings", "shop"), { paperWidth: "58mm" }));
  });
});
