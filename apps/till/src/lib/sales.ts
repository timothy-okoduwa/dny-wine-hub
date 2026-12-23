import {
  collection,
  doc,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  where,
  writeBatch,
  type Unsubscribe,
} from "firebase/firestore";
import {
  COLLECTIONS,
  formatReceiptNumber,
  getLagosDateKey,
  type PaymentMethod,
  type SaleDoc,
  type SaleItem,
  type SalePayment,
} from "@dny/shared";
import { db } from "./firebase.js";
import { getNextLocalReceiptSequence } from "./tillConfig.js";

export interface CartItem {
  key: string; // `${productId}:${packName || "single"}`
  productId: string;
  name: string;
  packName?: string;
  unitsPerQty: number; // 1 for single, pack.units for pack/case
  qty: number;
  unitPrice: number; // integer kobo per single or pack
  currentStock: number; // single units on record at time of adding
}

export interface CompletedSaleResult {
  saleId: string;
  receiptNo: string;
  dayKey: string;
  total: number;
  subtotal: number;
  discount: number;
  change: number;
  payments: SalePayment[];
  items: CartItem[];
  hasOutOfStockItem: boolean;
  cashierName: string;
  createdAt: Date;
}

/**
 * Executes checkout as ONE atomic Firestore writeBatch:
 *   1. sales/{saleId}
 *   2. products/{productId} stock decrement via increment()
 *   3. stockMovements/{movementId} negative 'sale' record
 *   4. dailySummaries/{yyyy-mm-dd} via increment()
 *
 * CRITICAL: Does NOT await batch.commit() before returning, because commit()
 * only resolves once the server confirms. Errors are surfaced via onSyncError.
 */
export async function completeSaleOfflineFirst(params: {
  items: CartItem[];
  subtotal: number;
  discount: number;
  total: number;
  payments: SalePayment[];
  change: number;
  cashierId: string;
  cashierName: string;
  shiftId?: string;
  onSyncError: (err: Error) => void;
}): Promise<CompletedSaleResult> {
  if (params.items.length === 0) {
    throw new Error("Cart is empty.");
  }

  // Receipt number generated locally (till ID + atomic local sequence).
  const { tillId, sequence } = await getNextLocalReceiptSequence();
  const receiptNo = formatReceiptNumber(tillId, sequence);
  const now = new Date();
  const dayKey = getLagosDateKey(now);

  const saleRef = doc(collection(db, COLLECTIONS.sales));
  const batch = writeBatch(db);

  // Aggregate total single units deducted per product so we update each product once.
  const unitsByProduct = new Map<string, { name: string; units: number; revenue: number; wasOutOfStock: boolean }>();
  let hasOutOfStockItem = false;

  const saleItems = params.items.map((item) => {
    const units = item.qty * item.unitsPerQty;
    const lineTotal = item.qty * item.unitPrice;
    const soldOutOfStock = item.currentStock < units;
    if (soldOutOfStock) hasOutOfStockItem = true;

    const existing = unitsByProduct.get(item.productId);
    if (existing) {
      existing.units += units;
      existing.revenue += lineTotal;
      existing.wasOutOfStock = existing.wasOutOfStock || soldOutOfStock;
    } else {
      unitsByProduct.set(item.productId, {
        name: item.name,
        units,
        revenue: lineTotal,
        wasOutOfStock: soldOutOfStock,
      });
    }

    const row: Record<string, unknown> = {
      productId: item.productId,
      name: item.name,
      qty: item.qty,
      units,
      price: item.unitPrice,
      lineTotal,
    };
    if (item.packName) row.packName = item.packName;
    if (soldOutOfStock) row.soldOutOfStock = true;
    return row;
  });

  // 1. Sale document
  batch.set(saleRef, {
    receiptNo,
    tillId,
    dayKey,
    items: saleItems,
    subtotal: params.subtotal,
    discount: params.discount,
    total: params.total,
    payments: params.payments,
    change: params.change,
    cashierId: params.cashierId,
    cashierName: params.cashierName,
    shiftId: params.shiftId || "unassigned",
    createdAt: serverTimestamp(),
    status: "completed",
    hasOutOfStockItem,
  });

  // 2 & 3. Product stock decrement + immutable stockMovement per product
  const byProductUpdate: Record<string, unknown> = {};
  for (const [productId, agg] of unitsByProduct.entries()) {
    const productRef = doc(db, COLLECTIONS.products, productId);
    const productPatch: Record<string, unknown> = {
      stock: increment(-agg.units),
      updatedAt: serverTimestamp(),
    };
    if (agg.wasOutOfStock) {
      productPatch.soldOutOfStock = true;
    }
    batch.update(productRef, productPatch);

    const movementRef = doc(collection(db, COLLECTIONS.stockMovements));
    batch.set(movementRef, {
      productId,
      productName: agg.name,
      change: -agg.units,
      reason: "sale",
      by: params.cashierId,
      at: serverTimestamp(),
      saleId: saleRef.id,
      note: receiptNo,
    });

    byProductUpdate[productId] = {
      name: agg.name,
      qty: increment(agg.units),
      revenue: increment(agg.revenue),
    };
  }

  // 4. Daily summary increment (Africa/Lagos dayKey)
  // Note: for cash payments, count only the net cash retained (tendered minus change).
  const methodTotals: Record<PaymentMethod, number> = {
    cash: 0,
    transfer: 0,
    card: 0,
  };
  let remainingChange = params.change;
  for (const p of params.payments) {
    if (p.method === "cash" && remainingChange > 0) {
      const deducted = Math.min(p.amount, remainingChange);
      methodTotals.cash += p.amount - deducted;
      remainingChange -= deducted;
    } else {
      methodTotals[p.method] += p.amount;
    }
  }

  const summaryRef = doc(db, COLLECTIONS.dailySummaries, dayKey);
  batch.set(
    summaryRef,
    {
      dayKey,
      total: increment(params.total),
      count: increment(1),
      byPaymentMethod: {
        cash: increment(methodTotals.cash),
        transfer: increment(methodTotals.transfer),
        card: increment(methodTotals.card),
      },
      byProduct: byProductUpdate,
      byCashier: {
        [params.cashierId]: {
          name: params.cashierName,
          total: increment(params.total),
          count: increment(1),
        },
      },
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );

  // Fire-and-forget commit so offline checkouts complete immediately.
  batch.commit().catch((err: unknown) => {
    params.onSyncError(
      new Error(
        `Sale ${receiptNo} failed to sync: ${err instanceof Error ? err.message : String(err)}`
      )
    );
  });

  return {
    saleId: saleRef.id,
    receiptNo,
    dayKey,
    total: params.total,
    subtotal: params.subtotal,
    discount: params.discount,
    change: params.change,
    payments: params.payments,
    items: params.items,
    hasOutOfStockItem,
    cashierName: params.cashierName,
    createdAt: now,
  };
}

export interface SaleRecord extends Omit<SaleDoc, "createdAt" | "voidedAt"> {
  createdAt: Date;
  voidedAt?: Date;
  hasPendingWrites: boolean;
}

/**
 * Watches sales history (owner sees all, cashier sees own).
 */
export function subscribeSales(
  cashierId: string,
  isOwner: boolean,
  onData: (sales: SaleRecord[]) => void,
  onError: (err: Error) => void,
  maxRows = 150
): Unsubscribe {
  const base = collection(db, COLLECTIONS.sales);
  const q = isOwner
    ? query(base, orderBy("createdAt", "desc"), limit(maxRows))
    : query(
        base,
        where("cashierId", "==", cashierId),
        orderBy("createdAt", "desc"),
        limit(maxRows)
      );

  return onSnapshot(
    q,
    { includeMetadataChanges: true },
    (snapshot) => {
      const items: SaleRecord[] = snapshot.docs.map((d) => {
        const data = d.data();
        const createdAt =
          data.createdAt?.toDate?.() instanceof Date
            ? (data.createdAt.toDate() as Date)
            : new Date();
        const voidedAt =
          data.voidedAt?.toDate?.() instanceof Date
            ? (data.voidedAt.toDate() as Date)
            : undefined;
        return {
          id: d.id,
          receiptNo: String(data.receiptNo ?? d.id),
          tillId: String(data.tillId ?? "T1"),
          dayKey: String(data.dayKey ?? getLagosDateKey(createdAt)),
          items: Array.isArray(data.items) ? (data.items as SaleItem[]) : [],
          subtotal: Number(data.subtotal ?? data.total ?? 0),
          discount: Number(data.discount ?? 0),
          total: Number(data.total ?? 0),
          payments: Array.isArray(data.payments)
            ? (data.payments as SalePayment[])
            : [],
          change: Number(data.change ?? 0),
          cashierId: String(data.cashierId ?? ""),
          cashierName: String(data.cashierName ?? "Staff"),
          shiftId: String(data.shiftId ?? "unassigned"),
          createdAt,
          status: data.status === "void" ? "void" : "completed",
          hasOutOfStockItem: data.hasOutOfStockItem === true,
          voidedBy: typeof data.voidedBy === "string" ? data.voidedBy : undefined,
          voidedAt,
          voidReason: typeof data.voidReason === "string" ? data.voidReason : undefined,
          hasPendingWrites: d.metadata.hasPendingWrites,
        };
      });
      onData(items);
    },
    onError
  );
}

/**
 * Owner-only atomic void of a completed sale:
 *   1. Updates sales/{saleId} status -> 'void' + void metadata
 *   2. Restores stock on each product via increment(+units)
 *   3. Appends immutable stockMovements entry with reason 'void'
 *   4. Reverses dailySummaries/{dayKey} totals & breakdowns
 *
 * Non-blocking commit so UI remains responsive; errors surface via onSyncError.
 */
export function voidSaleAtomic(params: {
  sale: SaleRecord;
  ownerUid: string;
  reason: string;
  onSyncError: (err: Error) => void;
}): void {
  const { sale } = params;
  if (sale.status === "void") {
    throw new Error("This sale is already voided.");
  }
  const cleanReason = params.reason.trim();
  if (!cleanReason) {
    throw new Error("Please enter a reason for voiding this sale.");
  }

  const batch = writeBatch(db);

  // 1. Mark sale void (matches firestore.rules immutability constraints)
  batch.update(doc(db, COLLECTIONS.sales, sale.id), {
    status: "void",
    voidedBy: params.ownerUid,
    voidedAt: serverTimestamp(),
    voidReason: cleanReason,
  });

  // 2 & 3. Restore stock + append 'void' stock movement per product
  const byProductUpdate: Record<string, unknown> = {};
  const unitsByProduct = new Map<string, { name: string; units: number; revenue: number }>();

  for (const item of sale.items) {
    const existing = unitsByProduct.get(item.productId);
    if (existing) {
      existing.units += item.units;
      existing.revenue += item.lineTotal;
    } else {
      unitsByProduct.set(item.productId, {
        name: item.name,
        units: item.units,
        revenue: item.lineTotal,
      });
    }
  }

  for (const [productId, agg] of unitsByProduct.entries()) {
    batch.update(doc(db, COLLECTIONS.products, productId), {
      stock: increment(agg.units),
      updatedAt: serverTimestamp(),
    });

    const movementRef = doc(collection(db, COLLECTIONS.stockMovements));
    batch.set(movementRef, {
      productId,
      productName: agg.name,
      change: agg.units,
      reason: "void",
      by: params.ownerUid,
      at: serverTimestamp(),
      saleId: sale.id,
      note: `Void ${sale.receiptNo}: ${cleanReason}`.slice(0, 300),
    });

    byProductUpdate[productId] = {
      name: agg.name,
      qty: increment(-agg.units),
      revenue: increment(-agg.revenue),
    };
  }

  // 4. Reverse daily summary net payment totals
  const methodTotals: Record<PaymentMethod, number> = {
    cash: 0,
    transfer: 0,
    card: 0,
  };
  let remainingChange = sale.change;
  for (const p of sale.payments) {
    if (p.method === "cash" && remainingChange > 0) {
      const deducted = Math.min(p.amount, remainingChange);
      methodTotals.cash += p.amount - deducted;
      remainingChange -= deducted;
    } else {
      methodTotals[p.method] += p.amount;
    }
  }

  batch.set(
    doc(db, COLLECTIONS.dailySummaries, sale.dayKey),
    {
      dayKey: sale.dayKey,
      total: increment(-sale.total),
      count: increment(-1),
      byPaymentMethod: {
        cash: increment(-methodTotals.cash),
        transfer: increment(-methodTotals.transfer),
        card: increment(-methodTotals.card),
      },
      byProduct: byProductUpdate,
      byCashier: {
        [sale.cashierId]: {
          name: sale.cashierName,
          total: increment(-sale.total),
          count: increment(-1),
        },
      },
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );

  batch.commit().catch((err: unknown) => {
    params.onSyncError(
      new Error(
        `Void for ${sale.receiptNo} failed to sync: ${err instanceof Error ? err.message : String(err)}`
      )
    );
  });
}

/**
 * Watches sales for `hasPendingWrites` so the top bar visibly tells the cashier
 * how many sales are waiting to sync to Firestore.
 */
export function subscribePendingSalesCount(
  cashierId: string,
  isOwner: boolean,
  onCount: (pendingCount: number) => void
): Unsubscribe {
  const base = collection(db, COLLECTIONS.sales);
  const q = isOwner ? query(base) : query(base, where("cashierId", "==", cashierId));
  return onSnapshot(q, { includeMetadataChanges: true }, (snapshot) => {
    let pending = 0;
    for (const d of snapshot.docs) {
      if (d.metadata.hasPendingWrites) pending++;
    }
    onCount(pending);
  });
}
