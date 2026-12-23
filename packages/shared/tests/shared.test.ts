import { describe, expect, it } from "vitest";
import {
  formatNaira,
  formatReceiptNumber,
  getLagosDateKey,
  getLagosDayBounds,
  listDayKeysInRange,
  multiplyKobo,
  nairaToKobo,
  normalizeTillId,
  productDocSchema,
  saleDocSchema,
  sumKobo,
} from "../src/index.js";

describe("money helpers", () => {
  it("converts Naira inputs to exact integer kobo", () => {
    expect(nairaToKobo(12500)).toBe(1250000);
    expect(nairaToKobo("₦12,500")).toBe(1250000);
    expect(nairaToKobo("19.99")).toBe(1999);
    expect(nairaToKobo("0.5")).toBe(50);
    expect(() => nairaToKobo("12.345")).toThrow();
  });

  it("formats kobo as Naira without unnecessary decimals", () => {
    expect(formatNaira(1250000)).toBe("₦12,500");
    expect(formatNaira(1250050)).toBe("₦12,500.50");
    expect(formatNaira(0)).toBe("₦0");
    expect(formatNaira(-50000)).toBe("-₦500");
  });

  it("rejects non-integer kobo", () => {
    expect(() => formatNaira(10.5)).toThrow();
    expect(() => sumKobo([100, 0.5])).toThrow();
    expect(multiplyKobo(250000, 3)).toBe(750000);
  });
});

describe("Africa/Lagos date helpers", () => {
  it("uses UTC+1 day boundary", () => {
    // 2026-12-22 23:30 UTC == 2026-12-23 00:30 WAT (Africa/Lagos)
    const lateUtc = new Date("2026-12-22T23:30:00.000Z");
    expect(getLagosDateKey(lateUtc)).toBe("2026-12-23");

    const bounds = getLagosDayBounds("2026-12-23");
    expect(bounds.start.toISOString()).toBe("2026-12-22T23:00:00.000Z");
    expect(bounds.end.toISOString()).toBe("2026-12-23T22:59:59.999Z");
  });

  it("lists inclusive day keys across a range", () => {
    expect(listDayKeysInRange("2026-12-20", "2026-12-22")).toEqual([
      "2026-12-20",
      "2026-12-21",
      "2026-12-22",
    ]);
  });
});

describe("receipt number helpers", () => {
  it("formats till-prefixed receipt numbers", () => {
    expect(normalizeTillId(" t1 ")).toBe("T1");
    expect(formatReceiptNumber("T1", 1)).toBe("T1-000001");
    expect(formatReceiptNumber("t2", 42)).toBe("T2-000042");
    expect(() => normalizeTillId("bad-id!")).toThrow();
  });
});

describe("schemas", () => {
  it("validates a product with packs", () => {
    const parsed = productDocSchema.parse({
      id: "prod-1",
      name: "Casillero del Diablo Cabernet",
      category: "Red Wine",
      size: "750ml",
      barcode: "7804320740018",
      sellPrice: 1250000,
      stock: 24,
      lowStockAt: 6,
      packs: [{ name: "Case (6)", barcode: "7804320740063", units: 6, price: 7200000 }],
      active: true,
      createdAt: "2026-12-22T14:00:00.000Z",
      updatedAt: "2026-12-22T14:00:00.000Z",
    });
    expect(parsed.packs).toHaveLength(1);
  });

  it("validates a completed sale", () => {
    const parsed = saleDocSchema.parse({
      id: "sale-1",
      receiptNo: "T1-000001",
      tillId: "T1",
      dayKey: "2026-12-22",
      items: [
        {
          productId: "prod-1",
          name: "Casillero del Diablo Cabernet",
          qty: 2,
          units: 2,
          price: 1250000,
          lineTotal: 2500000,
        },
      ],
      subtotal: 2500000,
      discount: 0,
      total: 2500000,
      payments: [{ method: "cash", amount: 3000000 }],
      change: 500000,
      cashierId: "uid-cashier",
      cashierName: "Ada",
      shiftId: "shift-1",
      createdAt: "2026-12-22T14:30:00.000Z",
      status: "completed",
      hasOutOfStockItem: false,
    });
    expect(parsed.total).toBe(2500000);
  });
});
