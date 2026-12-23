import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from "firebase/firestore";
import { COLLECTIONS, type ShiftStatus } from "@dny/shared";
import { db } from "./firebase.js";

export interface ShiftRecord {
  id: string;
  tillId: string;
  cashierId: string;
  cashierName: string;
  openingCash: number; // integer kobo
  expectedCash?: number;
  countedCash?: number;
  difference?: number;
  openedAt: Date;
  closedAt?: Date;
  status: ShiftStatus;
  notes?: string;
}

export function subscribeShifts(
  cashierId: string,
  isOwner: boolean,
  onData: (shifts: ShiftRecord[]) => void,
  onError: (err: Error) => void,
  maxRows = 100
): Unsubscribe {
  const base = collection(db, COLLECTIONS.shifts);
  const q = isOwner
    ? query(base, orderBy("openedAt", "desc"), limit(maxRows))
    : query(
        base,
        where("cashierId", "==", cashierId),
        orderBy("openedAt", "desc"),
        limit(maxRows)
      );

  return onSnapshot(
    q,
    (snapshot) => {
      const items: ShiftRecord[] = snapshot.docs.map((d) => {
        const data = d.data();
        const openedAt =
          data.openedAt?.toDate?.() instanceof Date
            ? (data.openedAt.toDate() as Date)
            : new Date();
        const closedAt =
          data.closedAt?.toDate?.() instanceof Date
            ? (data.closedAt.toDate() as Date)
            : undefined;
        return {
          id: d.id,
          tillId: String(data.tillId ?? "T1"),
          cashierId: String(data.cashierId ?? ""),
          cashierName: String(data.cashierName ?? "Staff"),
          openingCash: Number(data.openingCash ?? 0),
          expectedCash:
            typeof data.expectedCash === "number" ? data.expectedCash : undefined,
          countedCash:
            typeof data.countedCash === "number" ? data.countedCash : undefined,
          difference:
            typeof data.difference === "number" ? data.difference : undefined,
          openedAt,
          closedAt,
          status: data.status === "closed" ? "closed" : "open",
          notes: typeof data.notes === "string" ? data.notes : undefined,
        };
      });
      onData(items);
    },
    onError
  );
}

export function openShift(params: {
  tillId: string;
  cashierId: string;
  cashierName: string;
  openingCashKobo: number;
  notes?: string;
  onSyncError: (err: Error) => void;
}): string {
  const shiftRef = doc(collection(db, COLLECTIONS.shifts));
  const payload: Record<string, unknown> = {
    tillId: params.tillId,
    cashierId: params.cashierId,
    cashierName: params.cashierName,
    openingCash: Math.max(0, Math.round(params.openingCashKobo)),
    openedAt: serverTimestamp(),
    status: "open",
  };
  if (params.notes?.trim()) {
    payload.notes = params.notes.trim();
  }

  setDoc(shiftRef, payload).catch((err: unknown) => {
    params.onSyncError(err instanceof Error ? err : new Error(String(err)));
  });

  return shiftRef.id;
}

export function closeShift(params: {
  shiftId: string;
  expectedCashKobo: number;
  countedCashKobo: number;
  notes?: string;
  onSyncError: (err: Error) => void;
}): void {
  const expectedCash = Math.max(0, Math.round(params.expectedCashKobo));
  const countedCash = Math.max(0, Math.round(params.countedCashKobo));
  const difference = countedCash - expectedCash;

  const payload: Record<string, unknown> = {
    expectedCash,
    countedCash,
    difference,
    closedAt: serverTimestamp(),
    status: "closed",
  };
  if (params.notes?.trim()) {
    payload.notes = params.notes.trim();
  }

  updateDoc(doc(db, COLLECTIONS.shifts, params.shiftId), payload).catch((err: unknown) => {
    params.onSyncError(err instanceof Error ? err : new Error(String(err)));
  });
}
