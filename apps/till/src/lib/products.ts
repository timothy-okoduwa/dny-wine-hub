import {
  collection,
  doc,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  writeBatch,
  type Unsubscribe,
} from "firebase/firestore";
import {
  COLLECTIONS,
  type ProductDoc,
  type ProductPack,
  type StockMovementReason,
} from "@dny/shared";
import { db } from "./firebase.js";

export interface ProductInput {
  id?: string;
  name: string;
  category: string;
  size: string;
  barcode: string;
  sellPrice: number; // integer kobo
  costPrice?: number; // integer kobo (owner only)
  stock: number; // single units (integer)
  lowStockAt: number;
  packs: ProductPack[];
  active: boolean;
}

export function subscribeProducts(
  onData: (products: ProductDoc[], fromCache: boolean) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const q = query(collection(db, COLLECTIONS.products), orderBy("name", "asc"));
  return onSnapshot(
    q,
    { includeMetadataChanges: true },
    (snapshot) => {
      const items: ProductDoc[] = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          name: String(data.name ?? ""),
          category: String(data.category ?? "Uncategorized"),
          size: String(data.size ?? ""),
          barcode: String(data.barcode ?? ""),
          sellPrice: Number(data.sellPrice ?? 0),
          stock: Number(data.stock ?? 0),
          lowStockAt: Number(data.lowStockAt ?? 6),
          packs: Array.isArray(data.packs) ? (data.packs as ProductPack[]) : [],
          active: data.active !== false,
          soldOutOfStock: data.soldOutOfStock === true ? true : undefined,
          createdAt: data.createdAt?.toDate?.() ?? new Date(),
          updatedAt: data.updatedAt?.toDate?.() ?? new Date(),
        };
      });
      onData(items, snapshot.metadata.fromCache);
    },
    onError
  );
}

export function subscribeProductCosts(
  onData: (costsById: Record<string, number>) => void,
  onError: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    collection(db, COLLECTIONS.productCosts),
    (snapshot) => {
      const map: Record<string, number> = {};
      for (const d of snapshot.docs) {
        map[d.id] = Number(d.data().costPrice ?? 0);
      }
      onData(map);
    },
    onError
  );
}

export interface StockMovementRecord {
  id: string;
  productId: string;
  productName: string;
  change: number;
  reason: StockMovementReason;
  by: string;
  at: Date;
  note: string;
  saleId?: string;
}

export function subscribeStockMovements(
  onData: (items: StockMovementRecord[]) => void,
  onError: (err: Error) => void,
  maxRows = 150
): Unsubscribe {
  const q = query(
    collection(db, COLLECTIONS.stockMovements),
    orderBy("at", "desc"),
    limit(maxRows)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      onData(
        snapshot.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            productId: String(data.productId ?? ""),
            productName: String(data.productName ?? ""),
            change: Number(data.change ?? 0),
            reason: (data.reason as StockMovementReason) ?? "correction",
            by: String(data.by ?? ""),
            at: data.at?.toDate?.() instanceof Date ? (data.at.toDate() as Date) : new Date(),
            note: String(data.note ?? ""),
            saleId: typeof data.saleId === "string" ? data.saleId : undefined,
          };
        })
      );
    },
    onError
  );
}

/**
 * Saves a product (and optional owner-only costPrice) in ONE writeBatch.
 * Does not await commit forever so offline edits feel instant; errors are
 * reported via `onSyncError`.
 */
export function saveProduct(
  input: ProductInput,
  ownerUid: string,
  isNew: boolean,
  onSyncError: (err: Error) => void
): string {
  const productRef = input.id
    ? doc(db, COLLECTIONS.products, input.id)
    : doc(collection(db, COLLECTIONS.products));

  const batch = writeBatch(db);

  const payload: Record<string, unknown> = {
    name: input.name.trim(),
    category: input.category.trim(),
    size: input.size.trim(),
    barcode: input.barcode.trim(),
    sellPrice: Math.round(input.sellPrice),
    stock: Math.trunc(input.stock),
    lowStockAt: Math.max(0, Math.trunc(input.lowStockAt)),
    packs: input.packs.map((p) => ({
      name: p.name.trim(),
      barcode: p.barcode.trim(),
      units: Math.max(1, Math.trunc(p.units)),
      price: Math.max(0, Math.round(p.price)),
    })),
    active: input.active,
    updatedAt: serverTimestamp(),
  };

  if (isNew) {
    payload.createdAt = serverTimestamp();
    batch.set(productRef, payload);
  } else {
    batch.update(productRef, payload);
  }

  if (typeof input.costPrice === "number" && Number.isFinite(input.costPrice)) {
    const costRef = doc(db, COLLECTIONS.productCosts, productRef.id);
    batch.set(
      costRef,
      {
        productId: productRef.id,
        costPrice: Math.max(0, Math.round(input.costPrice)),
        updatedAt: serverTimestamp(),
        updatedBy: ownerUid,
      },
      { merge: true }
    );
  }

  batch.commit().catch((err: unknown) => {
    onSyncError(err instanceof Error ? err : new Error(String(err)));
  });

  return productRef.id;
}

/**
 * Updates only sellPrice on a product (owner quick price change).
 */
export function updateProductPrice(
  productId: string,
  newSellPriceKobo: number,
  onSyncError: (err: Error) => void
): void {
  const batch = writeBatch(db);
  batch.update(doc(db, COLLECTIONS.products, productId), {
    sellPrice: Math.max(0, Math.round(newSellPriceKobo)),
    updatedAt: serverTimestamp(),
  });
  batch.commit().catch((err: unknown) => {
    onSyncError(err instanceof Error ? err : new Error(String(err)));
  });
}

/**
 * Records a restock, breakage, or correction atomically with a stockMovements entry.
 */
export function adjustProductStock(params: {
  productId: string;
  productName: string;
  change: number; // positive for restock, negative for breakage, +/- for correction
  reason: Extract<StockMovementReason, "restock" | "breakage" | "correction">;
  byUid: string;
  note: string;
  onSyncError: (err: Error) => void;
}): void {
  if (!Number.isInteger(params.change) || params.change === 0) {
    throw new Error("Stock change must be a non-zero whole number.");
  }

  const batch = writeBatch(db);
  const productRef = doc(db, COLLECTIONS.products, params.productId);
  const movementRef = doc(collection(db, COLLECTIONS.stockMovements));

  batch.update(productRef, {
    stock: increment(params.change),
    soldOutOfStock: false,
    updatedAt: serverTimestamp(),
  });

  batch.set(movementRef, {
    productId: params.productId,
    productName: params.productName,
    change: params.change,
    reason: params.reason,
    by: params.byUid,
    at: serverTimestamp(),
    note: params.note.trim(),
  });

  batch.commit().catch((err: unknown) => {
    params.onSyncError(err instanceof Error ? err : new Error(String(err)));
  });
}

/**
 * Imports validated CSV rows in chunks (max 200 products = 400 writes per batch).
 */
export function batchImportProducts(
  rows: ProductInput[],
  ownerUid: string,
  onSyncError: (err: Error) => void
): void {
  const CHUNK_SIZE = 200;
  for (let i = 0; i < rows.length; i += CHUNK_SIZE) {
    const chunk = rows.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);
    for (const row of chunk) {
      const productRef = doc(collection(db, COLLECTIONS.products));
      batch.set(productRef, {
        name: row.name.trim(),
        category: row.category.trim(),
        size: row.size.trim(),
        barcode: row.barcode.trim(),
        sellPrice: Math.round(row.sellPrice),
        stock: Math.trunc(row.stock),
        lowStockAt: Math.max(0, Math.trunc(row.lowStockAt)),
        packs: [],
        active: row.active,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      if (typeof row.costPrice === "number") {
        batch.set(doc(db, COLLECTIONS.productCosts, productRef.id), {
          productId: productRef.id,
          costPrice: Math.max(0, Math.round(row.costPrice)),
          updatedAt: serverTimestamp(),
          updatedBy: ownerUid,
        });
      }
    }
    batch.commit().catch((err: unknown) => {
      onSyncError(err instanceof Error ? err : new Error(String(err)));
    });
  }
}
