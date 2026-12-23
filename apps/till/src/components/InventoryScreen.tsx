import { useMemo, useState } from "react";
import { AlertTriangle, History, PackagePlus, Search } from "lucide-react";
import { formatNaira, formatReceiptDateTime, type ProductDoc } from "@dny/shared";
import type { StockMovementRecord } from "../lib/products.js";

interface InventoryScreenProps {
  products: ProductDoc[];
  movements: StockMovementRecord[];
  isOwner: boolean;
  onQuickRestock: (product: ProductDoc) => void;
}

export function InventoryScreen({
  products,
  movements,
  isOwner,
  onQuickRestock,
}: InventoryScreenProps) {
  const [view, setView] = useState<"stock" | "movements">("stock");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"all" | "out" | "low">("all");

  const stats = useMemo(() => {
    const active = products.filter((p) => p.active);
    const out = active.filter((p) => p.stock <= 0).length;
    const low = active.filter((p) => p.stock > 0 && p.stock <= p.lowStockAt).length;
    return { total: active.length, out, low };
  }, [products]);

  const sorted = useMemo(() => {
    const term = search.trim().toLowerCase();
    return products
      .filter((p) => p.active)
      .filter((p) => {
        if (filter === "out") return p.stock <= 0;
        if (filter === "low") return p.stock > 0 && p.stock <= p.lowStockAt;
        return true;
      })
      .filter((p) => {
        if (!term) return true;
        return (
          p.name.toLowerCase().includes(term) ||
          p.category.toLowerCase().includes(term) ||
          p.barcode.toLowerCase().includes(term)
        );
      })
      .sort((a, b) => {
        // Out of stock (0) -> Low stock (1) -> In stock (2), then lowest stock first
        const rank = (p: ProductDoc) =>
          p.stock <= 0 ? 0 : p.stock <= p.lowStockAt ? 1 : 2;
        const diff = rank(a) - rank(b);
        if (diff !== 0) return diff;
        if (a.stock !== b.stock) return a.stock - b.stock;
        return a.name.localeCompare(b.name);
      });
  }, [products, search, filter]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-ink">Inventory</h1>
          <p className="text-sm text-ink-muted">
            Out-of-stock and low-stock items are shown first.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setView("stock")}
            className={`h-12 px-4 rounded-md border text-sm font-medium cursor-pointer ${
              view === "stock"
                ? "bg-ink text-white border-ink"
                : "bg-surface text-ink border-border hover:bg-surface-muted"
            }`}
          >
            Stock list
          </button>
          <button
            type="button"
            onClick={() => setView("movements")}
            className={`h-12 px-4 rounded-md border text-sm font-medium inline-flex items-center gap-1.5 cursor-pointer ${
              view === "movements"
                ? "bg-ink text-white border-ink"
                : "bg-surface text-ink border-border hover:bg-surface-muted"
            }`}
          >
            <History className="w-4 h-4" />
            Movements
          </button>
        </div>
      </div>

      {view === "movements" ? (
        <div className="bg-surface border border-border rounded-lg overflow-hidden">
          {movements.length === 0 ? (
            <div className="p-8 text-center text-sm text-ink-muted">
              No stock movements recorded yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left border-collapse">
                <thead className="bg-surface-muted border-b border-border text-ink-muted">
                  <tr>
                    <th className="py-3 px-4 font-medium">Date</th>
                    <th className="py-3 px-4 font-medium">Product</th>
                    <th className="py-3 px-4 font-medium">Reason</th>
                    <th className="py-3 px-4 font-medium text-right">Change</th>
                    <th className="py-3 px-4 font-medium">Note</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {movements.map((m) => (
                    <tr key={m.id} className="hover:bg-canvas">
                      <td className="py-3 px-4 text-xs text-ink-muted whitespace-nowrap">
                        {formatReceiptDateTime(m.at)}
                      </td>
                      <td className="py-3 px-4 font-medium text-ink">
                        {m.productName || m.productId}
                      </td>
                      <td className="py-3 px-4 capitalize text-ink-muted">{m.reason}</td>
                      <td
                        className={`py-3 px-4 text-right font-semibold tabular-nums ${
                          m.change > 0 ? "text-ok" : "text-danger"
                        }`}
                      >
                        {m.change > 0 ? `+${m.change}` : m.change}
                      </td>
                      <td className="py-3 px-4 text-xs text-ink-muted">{m.note || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setFilter("all")}
              className={`h-11 px-4 rounded-md border text-sm font-medium cursor-pointer ${
                filter === "all"
                  ? "bg-wine text-white border-wine"
                  : "bg-surface text-ink border-border hover:bg-surface-muted"
              }`}
            >
              All ({stats.total})
            </button>
            <button
              type="button"
              onClick={() => setFilter("out")}
              className={`h-11 px-4 rounded-md border text-sm font-medium cursor-pointer ${
                filter === "out"
                  ? "bg-danger text-white border-danger"
                  : "bg-surface text-danger border-border hover:bg-danger-soft"
              }`}
            >
              Out ({stats.out})
            </button>
            <button
              type="button"
              onClick={() => setFilter("low")}
              className={`h-11 px-4 rounded-md border text-sm font-medium cursor-pointer ${
                filter === "low"
                  ? "bg-warn text-white border-warn"
                  : "bg-surface text-warn border-border hover:bg-warn-soft"
              }`}
            >
              Low ({stats.low})
            </button>
          </div>

      <div className="relative">
        <Search className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search product name, category, or barcode..."
          className="w-full h-12 pl-10 pr-4 rounded-md border border-border bg-surface text-ink text-sm"
        />
      </div>

      <div className="bg-surface border border-border rounded-lg overflow-hidden">
        {sorted.length === 0 ? (
          <div className="p-8 text-center text-sm text-ink-muted">
            No products match this view.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left border-collapse">
              <thead className="bg-surface-muted border-b border-border text-ink-muted">
                <tr>
                  <th className="py-3 px-4 font-medium">Product</th>
                  <th className="py-3 px-4 font-medium">Category</th>
                  <th className="py-3 px-4 font-medium text-right">Sell price</th>
                  <th className="py-3 px-4 font-medium text-right">Stock (units)</th>
                  <th className="py-3 px-4 font-medium text-right">Low at</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {sorted.map((p) => {
                  const isOut = p.stock <= 0;
                  const isLow = p.stock > 0 && p.stock <= p.lowStockAt;
                  return (
                    <tr key={p.id} className="hover:bg-canvas">
                      <td className="py-3 px-4">
                        <div className="font-medium text-ink">{p.name}</div>
                        <div className="text-xs text-ink-muted">
                          {[p.size, p.barcode || "No barcode"].filter(Boolean).join(" · ")}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-ink-muted">{p.category}</td>
                      <td className="py-3 px-4 text-right font-medium tabular-nums text-ink">
                        {formatNaira(p.sellPrice)}
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-semibold tabular-nums ${
                          isOut ? "text-danger" : isLow ? "text-warn" : "text-ink"
                        }`}
                      >
                        {p.stock}
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums text-ink-muted">
                        {p.lowStockAt}
                      </td>
                      <td className="py-3 px-4">
                        {isOut ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-danger-soft text-danger text-xs font-medium">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            Out of stock
                          </span>
                        ) : isLow ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-warn-soft text-warn text-xs font-medium">
                            Low stock
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2.5 py-1 rounded-md bg-ok-soft text-ok text-xs font-medium">
                            In stock
                          </span>
                        )}
                        {p.soldOutOfStock && (
                          <span className="ml-1.5 inline-flex items-center px-2 py-0.5 rounded bg-danger-soft text-danger text-xs">
                            Flagged
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => onQuickRestock(p)}
                          className="h-10 px-3 rounded-md border border-border bg-surface hover:bg-wine-soft hover:text-wine hover:border-wine text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <PackagePlus className="w-3.5 h-3.5" />
                          {isOwner ? "Adjust" : "Restock"}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
        </>
      )}
    </div>
  );
}
