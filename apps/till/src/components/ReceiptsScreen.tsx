import { useMemo, useState } from "react";
import { AlertTriangle, Ban, CloudOff, Printer, Search, X } from "lucide-react";
import { formatNaira, formatReceiptDateTime, type PaperWidth } from "@dny/shared";
import { voidSaleAtomic, type SaleRecord } from "../lib/sales.js";
import type { ShopSettings } from "../lib/settings.js";
import { buildReceiptHtml, printReceiptHtml } from "../lib/receiptHtml.js";

interface ReceiptsScreenProps {
  sales: SaleRecord[];
  settings: ShopSettings;
  paperWidth: PaperWidth;
  selectedPrinter?: string;
  isOwner: boolean;
  ownerUid: string;
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
}

export function ReceiptsScreen({
  sales,
  settings,
  paperWidth,
  selectedPrinter,
  isOwner,
  ownerUid,
  onNotice,
  onError,
}: ReceiptsScreenProps) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"all" | "completed" | "void" | "flagged">("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [printing, setPrinting] = useState(false);
  const [voidTarget, setVoidTarget] = useState<SaleRecord | null>(null);
  const [voidReason, setVoidReason] = useState("");

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return sales
      .filter((s) => {
        if (filter === "completed") return s.status === "completed";
        if (filter === "void") return s.status === "void";
        if (filter === "flagged") return s.hasOutOfStockItem;
        return true;
      })
      .filter((s) => {
        if (!term) return true;
        return (
          s.receiptNo.toLowerCase().includes(term) ||
          s.cashierName.toLowerCase().includes(term) ||
          s.dayKey.includes(term)
        );
      });
  }, [sales, search, filter]);

  const selected = useMemo(
    () => filtered.find((s) => s.id === selectedId) ?? filtered[0] ?? null,
    [filtered, selectedId]
  );

  async function handleReprint(sale: SaleRecord) {
    setPrinting(true);
    const html = buildReceiptHtml(
      {
        receiptNo: sale.receiptNo,
        tillId: sale.tillId,
        cashierName: sale.cashierName,
        createdAt: sale.createdAt,
        items: sale.items.map((item) => ({
          name: item.name,
          packName: item.packName,
          qty: item.qty,
          price: item.price,
          lineTotal: item.lineTotal,
        })),
        subtotal: sale.subtotal,
        discount: sale.discount,
        total: sale.total,
        payments: sale.payments,
        change: sale.change,
        status: sale.status,
        isReprint: true,
      },
      settings,
      paperWidth
    );
    const res = await printReceiptHtml(html, selectedPrinter);
    setPrinting(false);
    if (res.ok) {
      onNotice(`Reprinted receipt ${sale.receiptNo}.`);
    } else {
      onError(
        `Print failed for ${sale.receiptNo}: ${res.error ?? "Unknown error"}. The sale is still safely saved.`
      );
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-ink">Receipts</h1>
          <p className="text-sm text-ink-muted">
            View sales history and reprint thermal receipts ({paperWidth}).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: "all", label: "All" },
              { id: "completed", label: "Completed" },
              { id: "void", label: "Void" },
              { id: "flagged", label: "Stock flagged" },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setFilter(opt.id)}
              className={`h-11 px-3.5 rounded-md border text-sm font-medium cursor-pointer ${
                filter === opt.id
                  ? "bg-wine text-white border-wine"
                  : "bg-surface text-ink border-border hover:bg-surface-muted"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      <div className="relative">
        <Search className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search receipt number, cashier, or date (yyyy-mm-dd)..."
          className="w-full h-12 pl-10 pr-4 rounded-md border border-border bg-surface text-sm text-ink"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Receipts list */}
        <div className="lg:col-span-7 bg-surface border border-border rounded-lg overflow-hidden">
          {filtered.length === 0 ? (
            <div className="p-8 text-center text-sm text-ink-muted">
              No receipts found.
            </div>
          ) : (
            <div className="divide-y divide-border max-h-[65vh] overflow-y-auto">
              {filtered.map((s) => {
                const active = selected?.id === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setSelectedId(s.id)}
                    className={`w-full text-left px-4 py-3 flex items-center justify-between gap-3 cursor-pointer ${
                      active ? "bg-wine-soft" : "hover:bg-canvas"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono font-semibold text-sm text-ink">
                          {s.receiptNo}
                        </span>
                        {s.status === "void" && (
                          <span className="px-2 py-0.5 rounded bg-danger-soft text-danger text-xs font-medium">
                            Void
                          </span>
                        )}
                        {s.hasOutOfStockItem && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-warn-soft text-warn text-xs font-medium">
                            <AlertTriangle className="w-3 h-3" />
                            Stock flag
                          </span>
                        )}
                        {s.hasPendingWrites && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-warn-soft text-warn text-xs">
                            <CloudOff className="w-3 h-3" />
                            Pending sync
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-ink-muted mt-0.5">
                        {formatReceiptDateTime(s.createdAt)} · {s.cashierName} ·{" "}
                        {s.payments.map((p) => p.method).join(" + ")}
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div
                        className={`text-base font-bold tabular-nums ${
                          s.status === "void" ? "line-through text-ink-muted" : "text-ink"
                        }`}
                      >
                        {formatNaira(s.total)}
                      </div>
                      <div className="text-xs text-ink-muted">
                        {s.items.reduce((acc, i) => acc + i.qty, 0)} item(s)
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Receipt preview + reprint */}
        <div className="lg:col-span-5 bg-surface border border-border rounded-lg p-5">
          {!selected ? (
            <div className="py-8 text-center text-sm text-ink-muted">
              Select a receipt to preview or reprint.
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h2 className="text-base font-semibold text-ink font-mono">
                  {selected.receiptNo}
                </h2>
                <div className="flex items-center gap-2">
                  {isOwner && selected.status === "completed" && (
                    <button
                      type="button"
                      onClick={() => {
                        setVoidTarget(selected);
                        setVoidReason("");
                      }}
                      className="h-12 px-3.5 rounded-md border border-danger text-danger bg-surface hover:bg-danger-soft text-sm font-medium inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Ban className="w-4 h-4" />
                      Void sale
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={printing}
                    onClick={() => void handleReprint(selected)}
                    className="h-12 px-4 rounded-md bg-wine hover:bg-wine-hover disabled:opacity-50 text-white text-sm font-medium inline-flex items-center gap-2 cursor-pointer"
                  >
                    <Printer className="w-4 h-4" />
                    {printing ? "Printing..." : "Reprint"}
                  </button>
                </div>
              </div>

              {/* Paper-width receipt preview */}
              <div
                className={`mx-auto border border-dashed border-border-strong bg-white p-4 font-mono text-xs leading-relaxed text-black ${
                  paperWidth === "58mm" ? "max-w-[260px]" : "max-w-[320px]"
                }`}
              >
                <div className="text-center mb-2">
                  <div className="font-bold text-sm">{settings.shopName}</div>
                  {settings.address && <div className="text-[11px]">{settings.address}</div>}
                  {settings.phone && <div className="text-[11px]">Tel: {settings.phone}</div>}
                  {selected.status === "void" && (
                    <div className="mt-1 inline-block border border-black px-2 py-0.5 font-bold">
                      VOIDED SALE
                    </div>
                  )}
                </div>

                <div className="border-t border-dashed border-black my-2" />
                <div className="flex justify-between">
                  <span>Receipt</span>
                  <span>{selected.receiptNo}</span>
                </div>
                <div className="flex justify-between">
                  <span>Date</span>
                  <span>{formatReceiptDateTime(selected.createdAt)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Till / Staff</span>
                  <span>
                    {selected.tillId} · {selected.cashierName}
                  </span>
                </div>

                <div className="border-t border-dashed border-black my-2" />
                <div className="space-y-1">
                  {selected.items.map((item, idx) => (
                    <div key={idx}>
                      <div className="font-semibold">
                        {item.name}
                        {item.packName ? ` (${item.packName})` : ""}
                      </div>
                      <div className="flex justify-between text-[11px]">
                        <span>
                          {item.qty} × {formatNaira(item.price)}
                        </span>
                        <span className="tabular-nums">{formatNaira(item.lineTotal)}</span>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="border-t border-dashed border-black my-2" />
                <div className="flex justify-between">
                  <span>Subtotal</span>
                  <span className="tabular-nums">{formatNaira(selected.subtotal)}</span>
                </div>
                {selected.discount > 0 && (
                  <div className="flex justify-between">
                    <span>Discount</span>
                    <span className="tabular-nums">-{formatNaira(selected.discount)}</span>
                  </div>
                )}
                <div className="flex justify-between font-bold text-sm pt-1">
                  <span>TOTAL</span>
                  <span className="tabular-nums">{formatNaira(selected.total)}</span>
                </div>

                <div className="border-t border-dashed border-black my-2" />
                {selected.payments.map((p, idx) => (
                  <div key={idx} className="flex justify-between capitalize">
                    <span>{p.method}</span>
                    <span className="tabular-nums">{formatNaira(p.amount)}</span>
                  </div>
                ))}
                <div className="flex justify-between font-bold">
                  <span>Change</span>
                  <span className="tabular-nums">{formatNaira(selected.change)}</span>
                </div>

                <div className="border-t border-dashed border-black my-2" />
                <div className="text-center text-[11px]">
                  {settings.receiptFooter || "Thank you for your patronage!"}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {voidTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-surface border border-border rounded-lg p-6">
            <div className="flex items-center justify-between mb-2">
              <h2 className="text-lg font-semibold text-ink">
                Void sale {voidTarget.receiptNo}
              </h2>
              <button
                type="button"
                onClick={() => setVoidTarget(null)}
                className="w-10 h-10 rounded-md hover:bg-surface-muted flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-sm text-ink-muted mb-4">
              This will mark the sale as <strong>void</strong>, restore{" "}
              {voidTarget.items.reduce((acc, i) => acc + i.units, 0)} single unit(s) back to stock,
              and adjust the daily summary.
            </p>
            <label className="block text-sm font-medium text-ink mb-1">Reason</label>
            <input
              type="text"
              autoFocus
              required
              value={voidReason}
              onChange={(e) => setVoidReason(e.target.value)}
              placeholder="e.g. Customer returned unopened bottle"
              className="w-full h-12 px-3 rounded-md border border-border bg-surface text-sm mb-4"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setVoidTarget(null)}
                className="h-12 px-4 rounded-md border border-border hover:bg-surface-muted text-sm font-medium cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!voidReason.trim()}
                onClick={() => {
                  try {
                    voidSaleAtomic({
                      sale: voidTarget,
                      ownerUid,
                      reason: voidReason,
                      onSyncError: (err) => onError(err.message),
                    });
                    onNotice(
                      `Voided ${voidTarget.receiptNo} and restored stock.`
                    );
                    setVoidTarget(null);
                  } catch (err) {
                    onError(err instanceof Error ? err.message : "Could not void sale.");
                  }
                }}
                className="h-12 px-5 rounded-md bg-danger hover:bg-red-800 disabled:opacity-50 text-white text-sm font-semibold cursor-pointer"
              >
                Confirm void
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
