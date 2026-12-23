import { z } from "zod";
import { TILL_ID_REGEX } from "./receipt.js";

/**
 * Shared primitives
 */
export const koboSchema = z.number().int().finite();
export const nonNegativeKoboSchema = koboSchema.min(0);
export const dayKeySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Expected yyyy-mm-dd");
export const tillIdSchema = z.string().trim().toUpperCase().regex(TILL_ID_REGEX);

export const userRoleSchema = z.enum(["owner", "cashier"]);
export type UserRole = z.infer<typeof userRoleSchema>;

export const paymentMethodSchema = z.enum(["cash", "transfer", "card"]);
export type PaymentMethod = z.infer<typeof paymentMethodSchema>;

export const paperWidthSchema = z.enum(["80mm", "58mm"]);
export type PaperWidth = z.infer<typeof paperWidthSchema>;

export const stockMovementReasonSchema = z.enum([
  "sale",
  "restock",
  "breakage",
  "correction",
  "void",
]);
export type StockMovementReason = z.infer<typeof stockMovementReasonSchema>;

export const saleStatusSchema = z.enum(["completed", "void"]);
export type SaleStatus = z.infer<typeof saleStatusSchema>;

export const shiftStatusSchema = z.enum(["open", "closed"]);
export type ShiftStatus = z.infer<typeof shiftStatusSchema>;

/**
 * Timestamp representation compatible with Firebase Client SDK, Admin SDK,
 * and plain Dates/ISO strings in tests.
 */
export const timestampLikeSchema = z.union([
  z.date(),
  z.string().datetime(),
  z.object({ seconds: z.number(), nanoseconds: z.number() }),
]);

/**
 * users/{uid}
 */
export const userDocSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1).max(120),
  email: z.string().email().optional(),
  role: userRoleSchema,
  active: z.boolean(),
  pinHash: z.string().min(1).optional(),
  createdAt: timestampLikeSchema,
  updatedAt: timestampLikeSchema,
});
export type UserDoc = z.infer<typeof userDocSchema>;

/**
 * products/{productId}
 */
export const productPackSchema = z.object({
  name: z.string().trim().min(1).max(80), // e.g. "Carton (12)", "Pack of 6"
  barcode: z.string().trim().max(64).default(""),
  units: z.number().int().min(1), // number of single units in this pack
  price: nonNegativeKoboSchema, // pack sell price in integer kobo
});
export type ProductPack = z.infer<typeof productPackSchema>;

export const productDocSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1).max(160),
  category: z.string().trim().min(1).max(80),
  size: z.string().trim().max(40).default(""), // e.g. "750ml", "330ml", "1L"
  barcode: z.string().trim().max(64).default(""),
  sellPrice: nonNegativeKoboSchema, // single unit sell price in kobo
  stock: z.number().int(), // in single units; can go negative if sold while 0 with warning
  lowStockAt: z.number().int().min(0).default(6),
  packs: z.array(productPackSchema).default([]),
  active: z.boolean().default(true),
  soldOutOfStock: z.boolean().optional(),
  createdAt: timestampLikeSchema,
  updatedAt: timestampLikeSchema,
});
export type ProductDoc = z.infer<typeof productDocSchema>;

/**
 * productCosts/{productId} (OWNER ONLY)
 */
export const productCostDocSchema = z.object({
  productId: z.string().min(1),
  costPrice: nonNegativeKoboSchema, // single unit cost price in kobo
  updatedAt: timestampLikeSchema,
  updatedBy: z.string().min(1),
});
export type ProductCostDoc = z.infer<typeof productCostDocSchema>;

/**
 * sales/{saleId}
 */
export const saleItemSchema = z.object({
  productId: z.string().min(1),
  name: z.string().trim().min(1),
  packName: z.string().trim().optional(),
  qty: z.number().int().min(1), // number of packs or single items bought
  units: z.number().int().min(1), // total single units deducted (qty * pack.units)
  price: nonNegativeKoboSchema, // price per unit/pack at time of sale
  lineTotal: nonNegativeKoboSchema, // qty * price
  soldOutOfStock: z.boolean().optional(),
});
export type SaleItem = z.infer<typeof saleItemSchema>;

export const salePaymentSchema = z.object({
  method: paymentMethodSchema,
  amount: nonNegativeKoboSchema,
});
export type SalePayment = z.infer<typeof salePaymentSchema>;

export const saleDocSchema = z.object({
  id: z.string().min(1),
  receiptNo: z.string().min(1),
  tillId: tillIdSchema,
  dayKey: dayKeySchema,
  items: z.array(saleItemSchema).min(1),
  subtotal: nonNegativeKoboSchema,
  discount: nonNegativeKoboSchema.default(0),
  total: nonNegativeKoboSchema,
  payments: z.array(salePaymentSchema).min(1),
  change: nonNegativeKoboSchema.default(0),
  cashierId: z.string().min(1),
  cashierName: z.string().trim().min(1),
  shiftId: z.string().min(1),
  createdAt: timestampLikeSchema,
  status: saleStatusSchema.default("completed"),
  hasOutOfStockItem: z.boolean().default(false),
  voidedBy: z.string().min(1).optional(),
  voidedAt: timestampLikeSchema.optional(),
  voidReason: z.string().trim().max(300).optional(),
});
export type SaleDoc = z.infer<typeof saleDocSchema>;

/**
 * stockMovements/{movementId}
 */
export const stockMovementDocSchema = z.object({
  id: z.string().min(1),
  productId: z.string().min(1),
  productName: z.string().trim().min(1).optional(),
  change: z.number().int().refine((n) => n !== 0, "Stock movement change cannot be zero"),
  reason: stockMovementReasonSchema,
  by: z.string().min(1),
  at: timestampLikeSchema,
  note: z.string().trim().max(300).optional(),
  saleId: z.string().min(1).optional(),
});
export type StockMovementDoc = z.infer<typeof stockMovementDocSchema>;

/**
 * dailySummaries/{yyyy-mm-dd}
 */
export const dailySummaryProductStatSchema = z.object({
  name: z.string(),
  qty: z.number().int(), // single units sold
  revenue: koboSchema,
});

export const dailySummaryCashierStatSchema = z.object({
  name: z.string(),
  total: koboSchema,
  count: z.number().int(),
});

export const dailySummaryDocSchema = z.object({
  dayKey: dayKeySchema,
  total: koboSchema.default(0),
  count: z.number().int().default(0),
  byPaymentMethod: z
    .object({
      cash: koboSchema.default(0),
      transfer: koboSchema.default(0),
      card: koboSchema.default(0),
    })
    .default({ cash: 0, transfer: 0, card: 0 }),
  byProduct: z.record(z.string(), dailySummaryProductStatSchema).default({}),
  byCashier: z.record(z.string(), dailySummaryCashierStatSchema).default({}),
  updatedAt: timestampLikeSchema.optional(),
});
export type DailySummaryDoc = z.infer<typeof dailySummaryDocSchema>;

/**
 * shifts/{shiftId}
 */
export const shiftDocSchema = z.object({
  id: z.string().min(1),
  tillId: tillIdSchema,
  cashierId: z.string().min(1),
  cashierName: z.string().trim().min(1),
  openingCash: nonNegativeKoboSchema,
  expectedCash: nonNegativeKoboSchema.optional(),
  countedCash: nonNegativeKoboSchema.optional(),
  difference: koboSchema.optional(), // countedCash - expectedCash
  openedAt: timestampLikeSchema,
  closedAt: timestampLikeSchema.optional(),
  status: shiftStatusSchema.default("open"),
  notes: z.string().trim().max(400).optional(),
});
export type ShiftDoc = z.infer<typeof shiftDocSchema>;

/**
 * settings/shop
 */
export const shopSettingsSchema = z.object({
  shopName: z.string().trim().min(1).max(120),
  address: z.string().trim().max(240).default(""),
  phone: z.string().trim().max(40).default(""),
  receiptFooter: z.string().trim().max(240).default("Thank you for your patronage!"),
  paperWidth: paperWidthSchema.default("80mm"),
  logoUrl: z.string().url().optional(),
  updatedAt: timestampLikeSchema.optional(),
  updatedBy: z.string().min(1).optional(),
});
export type ShopSettingsDoc = z.infer<typeof shopSettingsSchema>;

/**
 * tills/{tillId}
 */
export const tillDocSchema = z.object({
  id: tillIdSchema,
  label: z.string().trim().min(1).max(80),
  active: z.boolean().default(true),
  lastSeenAt: timestampLikeSchema.optional(),
  updatedAt: timestampLikeSchema.optional(),
});
export type TillDoc = z.infer<typeof tillDocSchema>;
