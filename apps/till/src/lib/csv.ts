import { nairaToKobo } from "@dny/shared";
import type { ProductInput } from "./products.js";

export interface ParsedCsvRow {
  rowNumber: number;
  product?: ProductInput;
  error?: string;
}

/**
 * Simple RFC-4180 aware CSV line splitter supporting quoted fields with commas.
 */
function splitCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      cells.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

/**
 * Parses a product CSV with header columns:
 * name, category, size, barcode, sellPrice (Naira), costPrice (Naira, optional), stock, lowStockAt
 */
export function parseProductsCsv(csvText: string): ParsedCsvRow[] {
  const lines = csvText
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length === 0) return [];

  const headerCells = splitCsvLine(lines[0] ?? "").map((h) => h.toLowerCase().replace(/\s+/g, ""));
  const idx = (aliases: string[]): number => headerCells.findIndex((h) => aliases.includes(h));

  const nameIdx = idx(["name", "product", "productname"]);
  const catIdx = idx(["category", "cat"]);
  const sizeIdx = idx(["size", "volume"]);
  const barcodeIdx = idx(["barcode", "ean", "upc"]);
  const sellIdx = idx(["sellprice", "price", "sell"]);
  const costIdx = idx(["costprice", "cost"]);
  const stockIdx = idx(["stock", "qty", "quantity"]);
  const lowIdx = idx(["lowstockat", "lowstock", "reorder"]);

  if (nameIdx === -1 || sellIdx === -1) {
    return [
      {
        rowNumber: 1,
        error: 'CSV header must include at least "name" and "sellPrice" columns.',
      },
    ];
  }

  const results: ParsedCsvRow[] = [];

  for (let i = 1; i < lines.length; i++) {
    const cells = splitCsvLine(lines[i] ?? "");
    const rowNumber = i + 1;
    const name = cells[nameIdx] ?? "";
    const sellRaw = cells[sellIdx] ?? "";

    if (!name) {
      results.push({ rowNumber, error: "Missing product name." });
      continue;
    }

    try {
      const sellPrice = nairaToKobo(sellRaw);
      if (sellPrice < 0) {
        results.push({ rowNumber, error: "Sell price cannot be negative." });
        continue;
      }

      const costRaw = costIdx >= 0 ? (cells[costIdx] ?? "") : "";
      const costPrice = costRaw ? nairaToKobo(costRaw) : undefined;
      const stockRaw = stockIdx >= 0 ? (cells[stockIdx] ?? "0") : "0";
      const lowRaw = lowIdx >= 0 ? (cells[lowIdx] ?? "6") : "6";

      const stock = Number.parseInt(stockRaw || "0", 10);
      const lowStockAt = Number.parseInt(lowRaw || "6", 10);
      if (!Number.isFinite(stock) || !Number.isFinite(lowStockAt) || lowStockAt < 0) {
        results.push({ rowNumber, error: "Stock and lowStockAt must be whole numbers." });
        continue;
      }

      results.push({
        rowNumber,
        product: {
          name,
          category: (catIdx >= 0 ? cells[catIdx] : "") || "Uncategorized",
          size: sizeIdx >= 0 ? (cells[sizeIdx] ?? "") : "",
          barcode: barcodeIdx >= 0 ? (cells[barcodeIdx] ?? "") : "",
          sellPrice,
          costPrice,
          stock,
          lowStockAt,
          packs: [],
          active: true,
        },
      });
    } catch (err) {
      results.push({
        rowNumber,
        error: err instanceof Error ? err.message : "Invalid numeric value.",
      });
    }
  }

  return results;
}
