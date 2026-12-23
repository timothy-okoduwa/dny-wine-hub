import { useEffect, useRef, useState } from "react";
import { Banknote, CheckCircle2, CreditCard, Landmark, Plus, Trash2, X } from "lucide-react";
import {
  QUICK_CASH_AMOUNTS_KOBO,
  formatNaira,
  koboToNaira,
  nairaToKobo,
  sumKobo,
  type PaymentMethod,
  type SalePayment,
} from "@dny/shared";

interface PaymentModalProps {
  totalKobo: number;
  hasOutOfStockItem: boolean;
  onConfirm: (payments: SalePayment[], changeKobo: number) => Promise<void>;
  onClose: () => void;
}

interface PaymentDraft {
  id: number;
  method: PaymentMethod;
  amountNaira: string;
}

const METHOD_META: Record<PaymentMethod, { label: string; icon: typeof Banknote }> = {
  cash: { label: "Cash", icon: Banknote },
  transfer: { label: "Transfer", icon: Landmark },
  card: { label: "Card", icon: CreditCard },
};

export function PaymentModal({
  totalKobo,
  hasOutOfStockItem,
  onConfirm,
  onClose,
}: PaymentModalProps) {
  const [mode, setMode] = useState<"single" | "split">("single");
  const [singleMethod, setSingleMethod] = useState<PaymentMethod>("cash");
  const [cashTenderedNaira, setCashTenderedNaira] = useState<string>(
    String(koboToNaira(totalKobo))
  );
  const [splits, setSplits] = useState<PaymentDraft[]>([
    { id: 1, method: "cash", amountNaira: "" },
    { id: 2, method: "transfer", amountNaira: "" },
  ]);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Strict ref guard so a rapid double click or double Enter can NEVER create two sales.
  const submittedRef = useRef(false);
  const nextIdRef = useRef(3);

  function safeParseKobo(raw: string): number {
    if (!raw.trim()) return 0;
    try {
      const k = nairaToKobo(raw);
      return k >= 0 ? k : 0;
    } catch {
      return 0;
    }
  }

  const payments: SalePayment[] =
    mode === "single"
      ? [
          {
            method: singleMethod,
            amount:
              singleMethod === "cash"
                ? safeParseKobo(cashTenderedNaira)
                : totalKobo,
          },
        ]
      : splits
          .map((s) => ({ method: s.method, amount: safeParseKobo(s.amountNaira) }))
          .filter((p) => p.amount > 0);

  const totalTendered = sumKobo(payments.map((p) => p.amount));
  const remaining = Math.max(0, totalKobo - totalTendered);
  const rawOverpay = Math.max(0, totalTendered - totalKobo);
  const cashTendered = sumKobo(
    payments.filter((p) => p.method === "cash").map((p) => p.amount)
  );
  // Change can only be given up to the amount paid in cash.
  const changeKobo = Math.min(rawOverpay, cashTendered);
  const nonCashOverpay = rawOverpay > cashTendered;
  const canComplete = totalTendered >= totalKobo && !nonCashOverpay && !submitting;

  async function handleComplete() {
    if (!canComplete || submittedRef.current) return;
    setError(null);
    submittedRef.current = true;
    setSubmitting(true);
    try {
      await onConfirm(payments, changeKobo);
    } catch (err) {
      submittedRef.current = false;
      setSubmitting(false);
      setError(err instanceof Error ? err.message : "Could not complete sale.");
    }
  }

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if (e.key === "Enter" && e.metaKey) {
        e.preventDefault();
        void handleComplete();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
      <div className="w-full max-w-xl bg-surface border border-border rounded-lg p-6 max-h-[92vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-4 mb-4">
          <div>
            <h2 className="text-lg font-semibold text-ink">Payment</h2>
            <p className="text-sm text-ink-muted">
              Card and transfer are recorded manually (no payment gateway).
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close payment"
            className="w-10 h-10 rounded-md hover:bg-surface-muted flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Amount due banner */}
        <div className="rounded-lg bg-wine-soft border border-wine/20 px-5 py-4 mb-4 flex items-center justify-between">
          <span className="text-sm font-medium text-wine">Total due</span>
          <span className="text-4xl font-bold text-wine tabular-nums">
            {formatNaira(totalKobo)}
          </span>
        </div>

        {hasOutOfStockItem && (
          <div className="mb-4 rounded-md border border-warn bg-warn-soft px-3 py-2 text-xs text-warn">
            One or more items have insufficient recorded stock. Sale is allowed and will be flagged for the owner.
          </div>
        )}

        {/* Single vs Split */}
        <div className="grid grid-cols-2 gap-2 mb-4">
          <button
            type="button"
            onClick={() => setMode("single")}
            className={`h-12 rounded-md border text-sm font-medium cursor-pointer ${
              mode === "single"
                ? "bg-ink text-white border-ink"
                : "bg-surface text-ink border-border hover:bg-surface-muted"
            }`}
          >
            Single method
          </button>
          <button
            type="button"
            onClick={() => setMode("split")}
            className={`h-12 rounded-md border text-sm font-medium cursor-pointer ${
              mode === "split"
                ? "bg-ink text-white border-ink"
                : "bg-surface text-ink border-border hover:bg-surface-muted"
            }`}
          >
            Split payment
          </button>
        </div>

        {mode === "single" ? (
          <div className="space-y-4">
            <div className="grid grid-cols-3 gap-2">
              {(["cash", "transfer", "card"] as const).map((m) => {
                const Icon = METHOD_META[m].icon;
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setSingleMethod(m)}
                    className={`h-14 rounded-md border text-sm font-medium flex flex-col items-center justify-center gap-1 cursor-pointer ${
                      singleMethod === m
                        ? "bg-wine text-white border-wine"
                        : "bg-surface text-ink border-border hover:bg-surface-muted"
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    {METHOD_META[m].label}
                  </button>
                );
              })}
            </div>

            {singleMethod === "cash" && (
              <div className="space-y-3">
                <div>
                  <label className="block text-sm font-medium text-ink mb-1">
                    Cash received (₦)
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    autoFocus
                    value={cashTenderedNaira}
                    onChange={(e) => setCashTenderedNaira(e.target.value)}
                    className="w-full h-14 px-4 rounded-md border border-border bg-surface text-2xl font-semibold text-ink tabular-nums"
                  />
                </div>

                <div className="grid grid-cols-4 gap-2">
                  <button
                    type="button"
                    onClick={() => setCashTenderedNaira(String(koboToNaira(totalKobo)))}
                    className="h-12 rounded-md border border-wine text-wine bg-wine-soft hover:bg-wine hover:text-white text-sm font-medium cursor-pointer"
                  >
                    Exact
                  </button>
                  {QUICK_CASH_AMOUNTS_KOBO.map((kobo) => (
                    <button
                      key={kobo}
                      type="button"
                      onClick={() => setCashTenderedNaira(String(koboToNaira(kobo)))}
                      className="h-12 rounded-md border border-border bg-surface hover:bg-surface-muted text-sm font-medium tabular-nums cursor-pointer"
                    >
                      {formatNaira(kobo)}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-2.5">
            {splits.map((s, idx) => (
              <div key={s.id} className="grid grid-cols-12 gap-2 items-center">
                <select
                  value={s.method}
                  onChange={(e) =>
                    setSplits((prev) =>
                      prev.map((row) =>
                        row.id === s.id
                          ? { ...row, method: e.target.value as PaymentMethod }
                          : row
                      )
                    )
                  }
                  className="col-span-4 h-12 px-3 rounded-md border border-border bg-surface text-sm"
                >
                  <option value="cash">Cash</option>
                  <option value="transfer">Transfer</option>
                  <option value="card">Card</option>
                </select>
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder="Amount (₦)"
                  value={s.amountNaira}
                  onChange={(e) =>
                    setSplits((prev) =>
                      prev.map((row) =>
                        row.id === s.id ? { ...row, amountNaira: e.target.value } : row
                      )
                    )
                  }
                  className="col-span-6 h-12 px-3 rounded-md border border-border bg-surface text-base font-medium tabular-nums"
                />
                <button
                  type="button"
                  disabled={splits.length <= 2}
                  onClick={() => setSplits((prev) => prev.filter((_, i) => i !== idx))}
                  aria-label="Remove split row"
                  className="col-span-2 h-12 rounded-md border border-border text-danger hover:bg-danger-soft disabled:opacity-40 flex items-center justify-center cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}

            <button
              type="button"
              onClick={() =>
                setSplits((prev) => [
                  ...prev,
                  { id: nextIdRef.current++, method: "card", amountNaira: "" },
                ])
              }
              className="h-10 px-3 rounded-md border border-border bg-surface hover:bg-surface-muted text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add method
            </button>
          </div>
        )}

        {/* Change / Remaining */}
        <div className="mt-5 rounded-lg border border-border bg-canvas px-5 py-4 flex items-center justify-between">
          {remaining > 0 ? (
            <>
              <span className="text-sm font-medium text-danger">Remaining</span>
              <span className="text-3xl font-bold text-danger tabular-nums">
                {formatNaira(remaining)}
              </span>
            </>
          ) : nonCashOverpay ? (
            <span className="text-sm font-medium text-danger">
              Card/transfer payments cannot exceed the total due.
            </span>
          ) : (
            <>
              <span className="text-sm font-medium text-ok">Change</span>
              <span className="text-4xl font-bold text-ok tabular-nums">
                {formatNaira(changeKobo)}
              </span>
            </>
          )}
        </div>

        {error && (
          <div className="mt-3 rounded-md border border-danger bg-danger-soft px-3 py-2 text-sm text-danger">
            {error}
          </div>
        )}

        <div className="mt-5 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="h-14 px-5 rounded-md border border-border bg-surface hover:bg-surface-muted text-sm font-medium cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!canComplete}
            onClick={() => void handleComplete()}
            className="h-14 px-7 rounded-md bg-wine hover:bg-wine-hover disabled:opacity-50 text-white text-base font-semibold inline-flex items-center gap-2 cursor-pointer"
          >
            <CheckCircle2 className="w-5 h-5" />
            {submitting ? "Saving sale..." : "Complete sale"}
          </button>
        </div>
      </div>
    </div>
  );
}
