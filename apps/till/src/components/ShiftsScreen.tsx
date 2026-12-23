import { useMemo, useState, type FormEvent } from "react";
import { Clock, LockKeyhole, Play } from "lucide-react";
import {
  formatNaira,
  formatReceiptDateTime,
  nairaToKobo,
  sumKobo,
} from "@dny/shared";
import type { SaleRecord } from "../lib/sales.js";
import { closeShift, openShift, type ShiftRecord } from "../lib/shifts.js";

interface ShiftsScreenProps {
  shifts: ShiftRecord[];
  sales: SaleRecord[];
  currentUserId: string;
  currentUserName: string;
  tillId: string;
  isOwner: boolean;
  onNotice: (msg: string) => void;
  onSyncError: (err: Error) => void;
}

/**
 * Computes net cash sales (cash tendered minus change) for a given shift,
 * ignoring voided sales.
 */
function calcCashSalesForShift(shiftId: string, sales: SaleRecord[]): number {
  const cashAmounts: number[] = [];
  for (const s of sales) {
    if (s.shiftId !== shiftId || s.status !== "completed") continue;
    let remainingChange = s.change;
    for (const p of s.payments) {
      if (p.method === "cash") {
        const deducted = Math.min(p.amount, remainingChange);
        cashAmounts.push(p.amount - deducted);
        remainingChange -= deducted;
      }
    }
  }
  return sumKobo(cashAmounts);
}

export function ShiftsScreen({
  shifts,
  sales,
  currentUserId,
  currentUserName,
  tillId,
  isOwner,
  onNotice,
  onSyncError,
}: ShiftsScreenProps) {
  const [openingNaira, setOpeningNaira] = useState("0");
  const [openNotes, setOpenNotes] = useState("");
  const [countedNaira, setCountedNaira] = useState("");
  const [closeNotes, setCloseNotes] = useState("");
  const [error, setError] = useState<string | null>(null);

  const myOpenShift = useMemo(
    () =>
      shifts.find((s) => s.cashierId === currentUserId && s.status === "open") ??
      null,
    [shifts, currentUserId]
  );

  const myShiftCashSales = useMemo(
    () => (myOpenShift ? calcCashSalesForShift(myOpenShift.id, sales) : 0),
    [myOpenShift, sales]
  );

  const expectedCash = myOpenShift ? myOpenShift.openingCash + myShiftCashSales : 0;

  const countedKoboPreview = useMemo(() => {
    if (!countedNaira.trim()) return null;
    try {
      const k = nairaToKobo(countedNaira);
      return k >= 0 ? k : null;
    } catch {
      return null;
    }
  }, [countedNaira]);

  const diffPreview =
    countedKoboPreview !== null ? countedKoboPreview - expectedCash : null;

  function handleOpenShift(e: FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      const openingCashKobo = nairaToKobo(openingNaira || "0");
      if (openingCashKobo < 0) {
        setError("Opening cash cannot be negative.");
        return;
      }
      openShift({
        tillId,
        cashierId: currentUserId,
        cashierName: currentUserName,
        openingCashKobo,
        notes: openNotes,
        onSyncError,
      });
      setOpeningNaira("0");
      setOpenNotes("");
      onNotice(`Shift opened on Till ${tillId} with ${formatNaira(openingCashKobo)}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invalid opening cash amount.");
    }
  }

  function handleCloseShift(e: FormEvent) {
    e.preventDefault();
    if (!myOpenShift) return;
    setError(null);
    try {
      const countedCashKobo = nairaToKobo(countedNaira);
      if (countedCashKobo < 0) {
        setError("Counted cash cannot be negative.");
        return;
      }
      closeShift({
        shiftId: myOpenShift.id,
        expectedCashKobo: expectedCash,
        countedCashKobo,
        notes: closeNotes,
        onSyncError,
      });
      const diff = countedCashKobo - expectedCash;
      setCountedNaira("");
      setCloseNotes("");
      onNotice(
        `Shift closed. Difference: ${diff > 0 ? `+${formatNaira(diff)}` : formatNaira(diff)}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invalid counted cash amount.");
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-ink">Shifts</h1>
        <p className="text-sm text-ink-muted">
          Open your till with starting cash, track expected cash, and close your shift to record any shortage or overage.
        </p>
      </div>

      {error && (
        <div className="rounded-md border border-danger bg-danger-soft px-4 py-2.5 text-sm text-danger">
          {error}
        </div>
      )}

      {/* Active shift card */}
      <section className="bg-surface border border-border rounded-lg p-5 max-w-2xl">
        {!myOpenShift ? (
          <form onSubmit={handleOpenShift} className="space-y-4">
            <div className="flex items-center gap-2">
              <Play className="w-5 h-5 text-wine" />
              <h2 className="text-base font-semibold text-ink">Open shift (Till {tillId})</h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-medium text-ink mb-1">
                  Opening cash float (₦)
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  required
                  value={openingNaira}
                  onChange={(e) => setOpeningNaira(e.target.value)}
                  placeholder="0"
                  className="w-full h-12 px-3 rounded-md border border-border bg-surface text-lg font-semibold tabular-nums"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-ink mb-1">
                  Note (optional)
                </label>
                <input
                  type="text"
                  value={openNotes}
                  onChange={(e) => setOpenNotes(e.target.value)}
                  placeholder="Morning float"
                  className="w-full h-12 px-3 rounded-md border border-border bg-surface text-sm"
                />
              </div>
            </div>

            <button
              type="submit"
              className="h-12 px-6 rounded-md bg-wine hover:bg-wine-hover text-white text-sm font-semibold cursor-pointer"
            >
              Open shift
            </button>
          </form>
        ) : (
          <form onSubmit={handleCloseShift} className="space-y-4">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <Clock className="w-5 h-5 text-ok" />
                <h2 className="text-base font-semibold text-ink">
                  Your open shift · Till {myOpenShift.tillId}
                </h2>
              </div>
              <span className="px-2.5 py-1 rounded bg-ok-soft text-ok text-xs font-medium">
                Opened {formatReceiptDateTime(myOpenShift.openedAt)}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="rounded-md bg-canvas border border-border p-3">
                <div className="text-xs text-ink-muted">Opening cash</div>
                <div className="text-lg font-bold tabular-nums text-ink mt-0.5">
                  {formatNaira(myOpenShift.openingCash)}
                </div>
              </div>
              <div className="rounded-md bg-canvas border border-border p-3">
                <div className="text-xs text-ink-muted">Cash sales</div>
                <div className="text-lg font-bold tabular-nums text-ink mt-0.5">
                  {formatNaira(myShiftCashSales)}
                </div>
              </div>
              <div className="rounded-md bg-wine-soft border border-wine/20 p-3">
                <div className="text-xs text-wine">Expected cash</div>
                <div className="text-lg font-bold tabular-nums text-wine mt-0.5">
                  {formatNaira(expectedCash)}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-medium text-ink mb-1">
                  Counted cash in drawer (₦)
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  required
                  value={countedNaira}
                  onChange={(e) => setCountedNaira(e.target.value)}
                  placeholder="Enter counted cash"
                  className="w-full h-12 px-3 rounded-md border border-border bg-surface text-lg font-semibold tabular-nums"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-ink mb-1">
                  Closing note (optional)
                </label>
                <input
                  type="text"
                  value={closeNotes}
                  onChange={(e) => setCloseNotes(e.target.value)}
                  placeholder="Any shortage / overage note"
                  className="w-full h-12 px-3 rounded-md border border-border bg-surface text-sm"
                />
              </div>
            </div>

            {diffPreview !== null && (
              <div
                className={`rounded-md border px-4 py-2.5 text-sm flex items-center justify-between ${
                  diffPreview === 0
                    ? "bg-ok-soft border-ok/30 text-ok"
                    : "bg-danger-soft border-danger/30 text-danger"
                }`}
              >
                <span>Difference (counted − expected)</span>
                <span className="font-bold tabular-nums">
                  {diffPreview > 0 ? `+${formatNaira(diffPreview)}` : formatNaira(diffPreview)}
                </span>
              </div>
            )}

            <button
              type="submit"
              className="h-12 px-6 rounded-md bg-ink hover:bg-black text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
            >
              <LockKeyhole className="w-4 h-4" />
              Close shift
            </button>
          </form>
        )}
      </section>

      {/* Shift history */}
      <section className="bg-surface border border-border rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-border">
          <h2 className="text-base font-semibold text-ink">
            {isOwner ? "All shifts" : "Your shift history"} ({shifts.length})
          </h2>
        </div>

        {shifts.length === 0 ? (
          <div className="p-8 text-center text-sm text-ink-muted">No shifts recorded yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left border-collapse">
              <thead className="bg-surface-muted border-b border-border text-ink-muted">
                <tr>
                  <th className="py-3 px-4 font-medium">Till / Staff</th>
                  <th className="py-3 px-4 font-medium">Opened</th>
                  <th className="py-3 px-4 font-medium">Closed</th>
                  <th className="py-3 px-4 font-medium text-right">Opening</th>
                  <th className="py-3 px-4 font-medium text-right">Expected</th>
                  <th className="py-3 px-4 font-medium text-right">Counted</th>
                  <th className="py-3 px-4 font-medium text-right">Diff</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {shifts.map((s) => {
                  const diff = s.difference;
                  return (
                    <tr key={s.id} className="hover:bg-canvas">
                      <td className="py-3 px-4">
                        <div className="font-medium text-ink">
                          {s.tillId} · {s.cashierName}
                        </div>
                        {s.notes && <div className="text-xs text-ink-muted">{s.notes}</div>}
                      </td>
                      <td className="py-3 px-4 text-xs text-ink-muted">
                        {formatReceiptDateTime(s.openedAt)}
                      </td>
                      <td className="py-3 px-4 text-xs text-ink-muted">
                        {s.status === "open" ? (
                          <span className="px-2 py-0.5 rounded bg-ok-soft text-ok font-medium">
                            Open
                          </span>
                        ) : s.closedAt ? (
                          formatReceiptDateTime(s.closedAt)
                        ) : (
                          "Closed"
                        )}
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums">
                        {formatNaira(s.openingCash)}
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums">
                        {typeof s.expectedCash === "number"
                          ? formatNaira(s.expectedCash)
                          : "—"}
                      </td>
                      <td className="py-3 px-4 text-right tabular-nums">
                        {typeof s.countedCash === "number"
                          ? formatNaira(s.countedCash)
                          : "—"}
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-semibold tabular-nums ${
                          typeof diff !== "number"
                            ? "text-ink-muted"
                            : diff === 0
                              ? "text-ok"
                              : "text-danger"
                        }`}
                      >
                        {typeof diff === "number"
                          ? diff > 0
                            ? `+${formatNaira(diff)}`
                            : formatNaira(diff)
                          : "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
