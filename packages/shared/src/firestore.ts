import type { z } from "zod";

/**
 * Centralized Firestore collection paths.
 */
export const COLLECTIONS = {
  users: "users",
  products: "products",
  productCosts: "productCosts",
  sales: "sales",
  stockMovements: "stockMovements",
  dailySummaries: "dailySummaries",
  shifts: "shifts",
  settings: "settings",
  tills: "tills",
} as const;

export const SETTINGS_DOC_ID = "shop";

/**
 * Minimal Firestore snapshot interface so `@dny/shared` stays decoupled from
 * having `firebase` as a runtime dependency (works with both Web SDK and Admin SDK).
 */
export interface FirestoreSnapshotLike {
  id: string;
  data(): Record<string, unknown> | undefined;
}

export interface GenericFirestoreConverter<T> {
  toFirestore(modelObject: T): Record<string, unknown>;
  fromFirestore(snapshot: FirestoreSnapshotLike): T;
}

/**
 * Builds a typed Firestore converter backed by a Zod schema.
 */
export function createZodConverter<T extends Record<string, unknown>>(
  schema: z.ZodType<T>,
  idField?: keyof T
): GenericFirestoreConverter<T> {
  return {
    toFirestore(model: T): Record<string, unknown> {
      const parsed = schema.parse(model);
      if (idField && idField in parsed) {
        const copy: Record<string, unknown> = { ...parsed };
        delete copy[String(idField)];
        return copy;
      }
      return { ...parsed };
    },
    fromFirestore(snapshot: FirestoreSnapshotLike): T {
      const raw = snapshot.data() ?? {};
      const withId = idField ? { ...raw, [idField]: snapshot.id } : raw;
      return schema.parse(withId);
    },
  };
}
