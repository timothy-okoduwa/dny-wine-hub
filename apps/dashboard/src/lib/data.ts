import {
  collection,
  doc,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from "firebase/firestore";
import {
  COLLECTIONS,
  getLagosDateKey,
  type DailySummaryDoc,
  type PaymentMethod,
  type ProductDoc,
  type SaleItem,
  type SalePayment,
  type UserRole,
} from "@dny/shared";
import { db } from "./firebase";

export interface DashSale {
  id: string;
  receiptNo: string;
  tillId: string;
  dayKey: string;
  items: SaleItem[];
  subtotal: number;
  discount: number;
  total: number;
  payments: SalePayment[];
  change: number;
  cashierId: string;
  cashierName: string;
  status: "completed" | "void";
  hasOutOfStockItem: boolean;
  voidReason?: string;
  createdAt: Date;
}

export interface DashShift {
  id: string;
  tillId: string;
  cashierName: string;
  openingCash: number;
  expectedCash?: number;
  countedCash?: number;
  difference?: number;
  status: "open" | "closed";
  openedAt: Date;
  closedAt?: Date;
}

export interface DashStaff {
  uid: string;
  name: string;
  email: string;
  role: UserRole;
  active: boolean;
}

export function subscribeTodaySummary(
  dayKey: string,
  onData: (summary: DailySummaryDoc | null, syncedAt: Date) => void,
  onError: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    doc(db, COLLECTIONS.dailySummaries, dayKey),
    (snap) => {
      if (!snap.exists()) {
        onData(null, new Date());
        return;
      }
      const d = snap.data();
      onData(
        {
          dayKey: String(d.dayKey ?? dayKey),
          total: Number(d.total ?? 0),
          count: Number(d.count ?? 0),
          byPaymentMethod: {
            cash: Number(d.byPaymentMethod?.cash ?? 0),
            transfer: Number(d.byPaymentMethod?.transfer ?? 0),
            card: Number(d.byPaymentMethod?.card ?? 0),
          },
          byProduct: (d.byProduct ?? {}) as DailySummaryDoc["byProduct"],
          byCashier: (d.byCashier ?? {}) as DailySummaryDoc["byCashier"],
        },
        new Date()
      );
    },
    onError
  );
}

export function subscribeSalesRange(
  startDayKey: string,
  endDayKey: string,
  onData: (sales: DashSale[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const q = query(
    collection(db, COLLECTIONS.sales),
    where("dayKey", ">=", startDayKey),
    where("dayKey", "<=", endDayKey),
    orderBy("dayKey", "asc"),
    orderBy("createdAt", "desc"),
    limit(500)
  );
  return onSnapshot(
    q,
    (snap) => {
      onData(
        snap.docs.map((d) => {
          const data = d.data();
          const createdAt =
            data.createdAt?.toDate?.() instanceof Date
              ? (data.createdAt.toDate() as Date)
              : new Date();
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
            status: data.status === "void" ? "void" : "completed",
            hasOutOfStockItem: data.hasOutOfStockItem === true,
            voidReason: typeof data.voidReason === "string" ? data.voidReason : undefined,
            createdAt,
          };
        })
      );
    },
    onError
  );
}

export function subscribeProducts(
  onData: (products: ProductDoc[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const q = query(collection(db, COLLECTIONS.products), orderBy("name", "asc"));
  return onSnapshot(
    q,
    (snap) => {
      onData(
        snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            name: String(data.name ?? ""),
            category: String(data.category ?? ""),
            size: String(data.size ?? ""),
            barcode: String(data.barcode ?? ""),
            sellPrice: Number(data.sellPrice ?? 0),
            stock: Number(data.stock ?? 0),
            lowStockAt: Number(data.lowStockAt ?? 6),
            packs: Array.isArray(data.packs) ? data.packs : [],
            active: data.active !== false,
            soldOutOfStock: data.soldOutOfStock === true ? true : undefined,
            createdAt: data.createdAt?.toDate?.() ?? new Date(),
            updatedAt: data.updatedAt?.toDate?.() ?? new Date(),
          };
        })
      );
    },
    onError
  );
}

export function subscribeCosts(
  onData: (costsById: Record<string, number>) => void,
  onError: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    collection(db, COLLECTIONS.productCosts),
    (snap) => {
      const map: Record<string, number> = {};
      for (const d of snap.docs) {
        map[d.id] = Number(d.data().costPrice ?? 0);
      }
      onData(map);
    },
    onError
  );
}

export function subscribeStaff(
  onData: (staff: DashStaff[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    query(collection(db, COLLECTIONS.users), orderBy("name", "asc")),
    (snap) => {
      onData(
        snap.docs.map((d) => ({
          uid: d.id,
          name: String(d.data().name ?? ""),
          email: String(d.data().email ?? ""),
          role: d.data().role === "owner" ? "owner" : "cashier",
          active: d.data().active !== false,
        }))
      );
    },
    onError
  );
}

export function subscribeShifts(
  onData: (shifts: DashShift[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    query(collection(db, COLLECTIONS.shifts), orderBy("openedAt", "desc"), limit(100)),
    (snap) => {
      onData(
        snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            tillId: String(data.tillId ?? "T1"),
            cashierName: String(data.cashierName ?? "Staff"),
            openingCash: Number(data.openingCash ?? 0),
            expectedCash: typeof data.expectedCash === "number" ? data.expectedCash : undefined,
            countedCash: typeof data.countedCash === "number" ? data.countedCash : undefined,
            difference: typeof data.difference === "number" ? data.difference : undefined,
            status: data.status === "closed" ? "closed" : "open",
            openedAt: data.openedAt?.toDate?.() ?? new Date(),
            closedAt: data.closedAt?.toDate?.(),
          };
        })
      );
    },
    onError
  );
}

export async function toggleStaffActive(uid: string, active: boolean): Promise<void> {
  await updateDoc(doc(db, COLLECTIONS.users, uid), {
    active,
    updatedAt: serverTimestamp(),
  });
}

export async function voidSaleFromDashboard(
  sale: DashSale,
  ownerUid: string,
  reason: string
): Promise<void> {
  const cleanReason = reason.trim();
  if (!cleanReason) throw new Error("Please enter a void reason.");

  const batch = writeBatch(db);
  batch.update(doc(db, COLLECTIONS.sales, sale.id), {
    status: "void",
    voidedBy: ownerUid,
    voidedAt: serverTimestamp(),
    voidReason: cleanReason,
  });

  const byProductUpdate: Record<string, unknown> = {};
  const aggByProduct = new Map<string, { name: string; units: number; revenue: number }>();

  for (const item of sale.items) {
    const existing = aggByProduct.get(item.productId);
    if (existing) {
      existing.units += item.units;
      existing.revenue += item.lineTotal;
    } else {
      aggByProduct.set(item.productId, {
        name: item.name,
        units: item.units,
        revenue: item.lineTotal,
      });
    }
  }

  for (const [productId, agg] of aggByProduct.entries()) {
    batch.update(doc(db, COLLECTIONS.products, productId), {
      stock: increment(agg.units),
      updatedAt: serverTimestamp(),
    });
    const mRef = doc(collection(db, COLLECTIONS.stockMovements));
    batch.set(mRef, {
      productId,
      productName: agg.name,
      change: agg.units,
      reason: "void",
      by: ownerUid,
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

  const methodTotals: Record<PaymentMethod, number> = { cash: 0, transfer: 0, card: 0 };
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

  await batch.commit();
}
