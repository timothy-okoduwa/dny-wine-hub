"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
  type User,
} from "firebase/auth";
import { doc, getDoc } from "firebase/firestore";
import {
  AlertTriangle,
  Ban,
  BarChart3,
  Boxes,
  Download,
  LogOut,
  Receipt,
  TrendingUp,
  Users,
  Wine,
  X,
} from "lucide-react";
import {
  COLLECTIONS,
  formatLagosTime,
  formatNaira,
  formatReceiptDateTime,
  getLagosDateKey,
  koboToNaira,
  sumKobo,
  type DailySummaryDoc,
  type ProductDoc,
} from "@dny/shared";
import { auth, db } from "@/lib/firebase";
import {
  subscribeCosts,
  subscribeProducts,
  subscribeSalesRange,
  subscribeShifts,
  subscribeStaff,
  subscribeTodaySummary,
  toggleStaffActive,
  voidSaleFromDashboard,
  type DashSale,
  type DashShift,
  type DashStaff,
} from "@/lib/data";

type Tab = "today" | "reports" | "inventory" | "sales" | "staff";

export function OwnerDashboard() {
  const [user, setUser] = useState<User | null>(null);
  const [ownerName, setOwnerName] = useState("Owner");
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [signingIn, setSigningIn] = useState(false);

  const [tab, setTab] = useState<Tab>("today");
  const todayKey = useMemo(() => getLagosDateKey(new Date()), []);
  const [startDate, setStartDate] = useState(todayKey);
  const [endDate, setEndDate] = useState(todayKey);

  const [summary, setSummary] = useState<DailySummaryDoc | null>(null);
  const [lastSynced, setLastSynced] = useState<Date | null>(null);
  const [sales, setSales] = useState<DashSale[]>([]);
  const [products, setProducts] = useState<ProductDoc[]>([]);
  const [costsById, setCostsById] = useState<Record<string, number>>({});
  const [shifts, setShifts] = useState<DashShift[]>([]);
  const [staff, setStaff] = useState<DashStaff[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [voidTarget, setVoidTarget] = useState<DashSale | null>(null);
  const [voidReason, setVoidReason] = useState("");

  // Register PWA service worker
  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }
  }, []);

  useEffect(() => {
    return onAuthStateChanged(auth, async (u) => {
      if (!u) {
        setUser(null);
        setAuthLoading(false);
        return;
      }
      try {
        const snap = await getDoc(doc(db, COLLECTIONS.users, u.uid));
        if (!snap.exists() || snap.data().active !== true || snap.data().role !== "owner") {
          setAuthError("Only active shop owners can access this dashboard.");
          await signOut(auth);
          setUser(null);
          setAuthLoading(false);
          return;
        }
        setOwnerName(String(snap.data().name ?? "Owner"));
        setAuthError(null);
        setUser(u);
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : "Could not verify owner role.");
        setUser(null);
      } finally {
        setAuthLoading(false);
      }
    });
  }, []);

  useEffect(() => {
    if (!user) return;
    const onErr = (err: Error) => setError(err.message);
    const unsubs = [
      subscribeTodaySummary(
        todayKey,
        (data, syncedAt) => {
          setSummary(data);
          setLastSynced(syncedAt);
        },
        onErr
      ),
      subscribeProducts(setProducts, onErr),
      subscribeCosts(setCostsById, onErr),
      subscribeShifts(setShifts, onErr),
      subscribeStaff(setStaff, onErr),
    ];
    return () => {
      for (const u of unsubs) u();
    };
  }, [user, todayKey]);

  useEffect(() => {
    if (!user) return;
    return subscribeSalesRange(startDate, endDate, setSales, (err) =>
      setError(err.message)
    );
  }, [user, startDate, endDate]);

  async function handleSignIn(e: FormEvent) {
    e.preventDefault();
    setAuthError(null);
    setSigningIn(true);
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
    } catch {
      setAuthError("Incorrect email or password.");
    } finally {
      setSigningIn(false);
    }
  }

  const completedSales = useMemo(
    () => sales.filter((s) => s.status === "completed"),
    [sales]
  );

  const reportStats = useMemo(() => {
    const revenue = sumKobo(completedSales.map((s) => s.total));
    let estimatedCost = 0;
    let cash = 0;
    let transfer = 0;
    let card = 0;
    for (const s of completedSales) {
      for (const item of s.items) {
        const unitCost = costsById[item.productId] ?? 0;
        estimatedCost += unitCost * item.units;
      }
      let rem = s.change;
      for (const p of s.payments) {
        if (p.method === "cash" && rem > 0) {
          const d = Math.min(p.amount, rem);
          cash += p.amount - d;
          rem -= d;
        } else if (p.method === "cash") {
          cash += p.amount;
        } else if (p.method === "transfer") {
          transfer += p.amount;
        } else {
          card += p.amount;
        }
      }
    }
    return {
      revenue,
      count: completedSales.length,
      estimatedCost,
      estimatedProfit: revenue - estimatedCost,
      cash,
      transfer,
      card,
    };
  }, [completedSales, costsById]);

  const bestSellers = useMemo(() => {
    const entries = Object.entries(summary?.byProduct ?? {});
    return entries
      .map(([id, val]) => ({ id, name: val.name, qty: val.qty, revenue: val.revenue }))
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 8);
  }, [summary]);

  const cashiersToday = useMemo(() => {
    return Object.entries(summary?.byCashier ?? {})
      .map(([id, val]) => ({ id, name: val.name, total: val.total, count: val.count }))
      .sort((a, b) => b.total - a.total);
  }, [summary]);

  const sortedInventory = useMemo(() => {
    return products
      .filter((p) => p.active)
      .sort((a, b) => {
        const rank = (p: ProductDoc) =>
          p.stock <= 0 ? 0 : p.stock <= p.lowStockAt ? 1 : 2;
        const diff = rank(a) - rank(b);
        return diff !== 0 ? diff : a.stock - b.stock;
      });
  }, [products]);

  function exportCsv() {
    const header = [
      "Receipt No",
      "Date",
      "Day",
      "Till",
      "Cashier",
      "Status",
      "Payment Methods",
      "Total (NGN)",
      "Stock Flagged",
    ];
    const rows = sales.map((s) => [
      s.receiptNo,
      s.createdAt.toISOString(),
      s.dayKey,
      s.tillId,
      s.cashierName,
      s.status,
      s.payments.map((p) => `${p.method}:${koboToNaira(p.amount)}`).join(" | "),
      String(koboToNaira(s.total)),
      s.hasOutOfStockItem ? "yes" : "no",
    ]);
    const csv = [header, ...rows]
      .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(","))
      .join("\n");

    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `dny-sales-${startDate}-to-${endDate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm text-ink-muted">
        Loading dashboard...
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-canvas flex items-center justify-center p-5">
        <div className="w-full max-w-sm bg-surface border border-border rounded-lg p-7">
          <div className="flex items-center gap-3 mb-5">
            <div className="w-11 h-11 rounded-lg bg-wine text-white flex items-center justify-center">
              <Wine className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-semibold text-ink">DNY Wine Hub</h1>
              <p className="text-xs text-ink-muted">Owner dashboard</p>
            </div>
          </div>

          {authError && (
            <div className="mb-4 rounded-md border border-danger bg-danger-soft px-3 py-2 text-sm text-danger">
              {authError}
            </div>
          )}

          <form onSubmit={handleSignIn} className="space-y-3.5">
            <div>
              <label className="block text-sm font-medium text-ink mb-1">Owner email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full h-12 px-3 rounded-md border border-border bg-surface text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-ink mb-1">Password</label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full h-12 px-3 rounded-md border border-border bg-surface text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={signingIn}
              className="w-full h-12 rounded-md bg-wine hover:bg-wine-hover disabled:opacity-50 text-white font-medium text-sm cursor-pointer"
            >
              {signingIn ? "Signing in..." : "Sign in"}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-canvas pb-24">
      <header className="sticky top-0 z-20 bg-surface border-b border-border px-4 py-3">
        <div className="max-w-4xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-md bg-wine text-white flex items-center justify-center shrink-0">
              <Wine className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-semibold text-ink truncate">DNY Wine Hub</div>
              <div className="text-xs text-ink-muted truncate">
                {ownerName}
                {lastSynced ? ` · Synced ${formatLagosTime(lastSynced)}` : ""}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void signOut(auth)}
            className="h-10 px-3 rounded-md border border-border bg-surface hover:bg-surface-muted text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign out
          </button>
        </div>
      </header>

      <main className="max-w-4xl mx-auto p-4 space-y-4">
        {error && (
          <div className="flex items-center justify-between rounded-md border border-danger bg-danger-soft px-3 py-2 text-sm text-danger">
            <span>{error}</span>
            <button type="button" onClick={() => setError(null)} className="cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
        {notice && (
          <div className="flex items-center justify-between rounded-md border border-ok/30 bg-ok-soft px-3 py-2 text-sm text-ok">
            <span>{notice}</span>
            <button type="button" onClick={() => setNotice(null)} className="cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {tab === "today" && (
          <div className="space-y-4">
            <section className="bg-wine text-white rounded-lg p-5">
              <div className="text-xs opacity-85">Today ({todayKey})</div>
              <div className="text-4xl font-bold tabular-nums mt-1">
                {formatNaira(summary?.total ?? 0)}
              </div>
              <div className="text-sm opacity-90 mt-1 tabular-nums">
                {summary?.count ?? 0} completed sale{(summary?.count ?? 0) === 1 ? "" : "s"}
              </div>
            </section>

            <section className="grid grid-cols-3 gap-2.5">
              <div className="bg-surface border border-border rounded-lg p-3.5">
                <div className="text-xs text-ink-muted">Cash</div>
                <div className="text-base sm:text-lg font-bold tabular-nums mt-0.5">
                  {formatNaira(summary?.byPaymentMethod.cash ?? 0)}
                </div>
              </div>
              <div className="bg-surface border border-border rounded-lg p-3.5">
                <div className="text-xs text-ink-muted">Transfer</div>
                <div className="text-base sm:text-lg font-bold tabular-nums mt-0.5">
                  {formatNaira(summary?.byPaymentMethod.transfer ?? 0)}
                </div>
              </div>
              <div className="bg-surface border border-border rounded-lg p-3.5">
                <div className="text-xs text-ink-muted">Card</div>
                <div className="text-base sm:text-lg font-bold tabular-nums mt-0.5">
                  {formatNaira(summary?.byPaymentMethod.card ?? 0)}
                </div>
              </div>
            </section>

            <section className="bg-surface border border-border rounded-lg p-4">
              <h2 className="text-sm font-semibold text-ink mb-3">Best sellers today</h2>
              {bestSellers.length === 0 ? (
                <p className="text-sm text-ink-muted">No sales recorded today yet.</p>
              ) : (
                <div className="divide-y divide-border">
                  {bestSellers.map((item) => (
                    <div key={item.id} className="py-2.5 flex items-center justify-between gap-2 text-sm">
                      <div className="min-w-0">
                        <div className="font-medium text-ink truncate">{item.name}</div>
                        <div className="text-xs text-ink-muted tabular-nums">{item.qty} sold</div>
                      </div>
                      <div className="font-semibold tabular-nums">{formatNaira(item.revenue)}</div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="bg-surface border border-border rounded-lg p-4">
              <h2 className="text-sm font-semibold text-ink mb-3">By staff today</h2>
              {cashiersToday.length === 0 ? (
                <p className="text-sm text-ink-muted">No staff sales yet today.</p>
              ) : (
                <div className="divide-y divide-border">
                  {cashiersToday.map((c) => (
                    <div key={c.id} className="py-2.5 flex items-center justify-between gap-2 text-sm">
                      <div>
                        <div className="font-medium text-ink">{c.name}</div>
                        <div className="text-xs text-ink-muted tabular-nums">{c.count} sale(s)</div>
                      </div>
                      <div className="font-semibold tabular-nums">{formatNaira(c.total)}</div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}

        {tab === "reports" && (
          <div className="space-y-4">
            <section className="bg-surface border border-border rounded-lg p-4 space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-ink-muted mb-1">From</label>
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full h-11 px-3 rounded-md border border-border bg-surface text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-ink-muted mb-1">To</label>
                  <input
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full h-11 px-3 rounded-md border border-border bg-surface text-sm"
                  />
                </div>
              </div>
              <button
                type="button"
                onClick={exportCsv}
                disabled={sales.length === 0}
                className="w-full h-12 rounded-md bg-wine hover:bg-wine-hover disabled:opacity-50 text-white text-sm font-medium inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                Export CSV ({sales.length} rows)
              </button>
            </section>

            <section className="grid grid-cols-2 gap-2.5">
              <div className="bg-surface border border-border rounded-lg p-4">
                <div className="text-xs text-ink-muted">Revenue</div>
                <div className="text-xl font-bold tabular-nums mt-1">
                  {formatNaira(reportStats.revenue)}
                </div>
                <div className="text-xs text-ink-muted mt-0.5 tabular-nums">
                  {reportStats.count} sales
                </div>
              </div>
              <div className="bg-surface border border-border rounded-lg p-4">
                <div className="text-xs text-ink-muted">Estimated profit</div>
                <div className="text-xl font-bold text-ok tabular-nums mt-1">
                  {formatNaira(reportStats.estimatedProfit)}
                </div>
                <div className="text-xs text-ink-muted mt-0.5 tabular-nums">
                  Cost: {formatNaira(reportStats.estimatedCost)}
                </div>
              </div>
            </section>

            <section className="grid grid-cols-3 gap-2.5">
              <div className="bg-surface border border-border rounded-lg p-3">
                <div className="text-xs text-ink-muted">Cash</div>
                <div className="text-sm font-bold tabular-nums mt-0.5">{formatNaira(reportStats.cash)}</div>
              </div>
              <div className="bg-surface border border-border rounded-lg p-3">
                <div className="text-xs text-ink-muted">Transfer</div>
                <div className="text-sm font-bold tabular-nums mt-0.5">{formatNaira(reportStats.transfer)}</div>
              </div>
              <div className="bg-surface border border-border rounded-lg p-3">
                <div className="text-xs text-ink-muted">Card</div>
                <div className="text-sm font-bold tabular-nums mt-0.5">{formatNaira(reportStats.card)}</div>
              </div>
            </section>
          </div>
        )}

        {tab === "inventory" && (
          <section className="bg-surface border border-border rounded-lg divide-y divide-border overflow-hidden">
            {sortedInventory.map((p) => {
              const out = p.stock <= 0;
              const low = p.stock > 0 && p.stock <= p.lowStockAt;
              return (
                <div key={p.id} className="px-4 py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-medium text-sm text-ink truncate">{p.name}</div>
                    <div className="text-xs text-ink-muted tabular-nums">
                      {p.category} · {formatNaira(p.sellPrice)}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div
                      className={`text-base font-bold tabular-nums ${
                        out ? "text-danger" : low ? "text-warn" : "text-ok"
                      }`}
                    >
                      {p.stock} left
                    </div>
                    {out && (
                      <div className="text-[11px] text-danger inline-flex items-center gap-0.5">
                        <AlertTriangle className="w-3 h-3" /> Out
                      </div>
                    )}
                    {low && <div className="text-[11px] text-warn">Low</div>}
                  </div>
                </div>
              );
            })}
          </section>
        )}

        {tab === "sales" && (
          <section className="bg-surface border border-border rounded-lg divide-y divide-border overflow-hidden">
            {sales.length === 0 ? (
              <div className="p-8 text-center text-sm text-ink-muted">
                No sales in selected date range.
              </div>
            ) : (
              sales.map((s) => (
                <div key={s.id} className="px-4 py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono font-semibold text-sm">{s.receiptNo}</span>
                      {s.status === "void" && (
                        <span className="px-1.5 py-0.5 rounded bg-danger-soft text-danger text-[11px] font-medium">
                          Void
                        </span>
                      )}
                      {s.hasOutOfStockItem && (
                        <span className="px-1.5 py-0.5 rounded bg-warn-soft text-warn text-[11px] font-medium">
                          Stock flag
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-ink-muted">
                      {formatReceiptDateTime(s.createdAt)} · {s.cashierName}
                    </div>
                    {s.voidReason && (
                      <div className="text-xs text-danger mt-0.5">Reason: {s.voidReason}</div>
                    )}
                  </div>
                  <div className="text-right shrink-0 flex items-center gap-2">
                    <span
                      className={`text-sm font-bold tabular-nums ${
                        s.status === "void" ? "line-through text-ink-muted" : "text-ink"
                      }`}
                    >
                      {formatNaira(s.total)}
                    </span>
                    {s.status === "completed" && (
                      <button
                        type="button"
                        onClick={() => {
                          setVoidTarget(s);
                          setVoidReason("");
                        }}
                        className="h-9 px-2.5 rounded border border-danger text-danger hover:bg-danger-soft text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Ban className="w-3.5 h-3.5" />
                        Void
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </section>
        )}

        {tab === "staff" && (
          <div className="space-y-4">
            <section className="bg-surface border border-border rounded-lg overflow-hidden">
              <div className="px-4 py-3 border-b border-border text-sm font-semibold">
                Staff accounts
              </div>
              <div className="divide-y divide-border">
                {staff.map((m) => (
                  <div key={m.uid} className="px-4 py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="font-medium text-sm text-ink truncate">{m.name}</div>
                      <div className="text-xs text-ink-muted truncate">
                        {m.email} · {m.role}
                      </div>
                    </div>
                    {m.uid === user.uid ? (
                      <span className="text-xs text-ink-muted">You</span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void toggleStaffActive(m.uid, !m.active)}
                        className={`h-9 px-3 rounded border text-xs font-medium cursor-pointer ${
                          m.active
                            ? "border-border text-danger hover:bg-danger-soft"
                            : "border-border text-ok hover:bg-ok-soft"
                        }`}
                      >
                        {m.active ? "Disable" : "Enable"}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </section>

            <section className="bg-surface border border-border rounded-lg overflow-hidden">
              <div className="px-4 py-3 border-b border-border text-sm font-semibold">
                Shift differences
              </div>
              {shifts.length === 0 ? (
                <div className="p-6 text-center text-sm text-ink-muted">No shifts yet.</div>
              ) : (
                <div className="divide-y divide-border">
                  {shifts.map((sh) => (
                    <div key={sh.id} className="px-4 py-3 flex items-center justify-between gap-3 text-sm">
                      <div>
                        <div className="font-medium">
                          {sh.tillId} · {sh.cashierName}
                        </div>
                        <div className="text-xs text-ink-muted">
                          {formatReceiptDateTime(sh.openedAt)} · {sh.status}
                        </div>
                      </div>
                      <div
                        className={`font-bold tabular-nums ${
                          typeof sh.difference !== "number"
                            ? "text-ink-muted"
                            : sh.difference === 0
                              ? "text-ok"
                              : "text-danger"
                        }`}
                      >
                        {typeof sh.difference === "number"
                          ? sh.difference > 0
                            ? `+${formatNaira(sh.difference)}`
                            : formatNaira(sh.difference)
                          : "Open"}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}
      </main>

      {/* Bottom mobile-first tab bar */}
      <nav className="fixed bottom-0 inset-x-0 z-30 bg-surface border-t border-border">
        <div className="max-w-4xl mx-auto grid grid-cols-5">
          {(
            [
              { id: "today", label: "Today", icon: TrendingUp },
              { id: "reports", label: "Reports", icon: BarChart3 },
              { id: "inventory", label: "Stock", icon: Boxes },
              { id: "sales", label: "Sales", icon: Receipt },
              { id: "staff", label: "Staff", icon: Users },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`h-16 flex flex-col items-center justify-center gap-1 text-[11px] font-medium cursor-pointer ${
                  active ? "text-wine" : "text-ink-muted"
                }`}
              >
                <Icon className="w-5 h-5" />
                {item.label}
              </button>
            );
          })}
        </div>
      </nav>

      {voidTarget && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-surface border border-border rounded-lg p-5 space-y-3">
            <h2 className="text-base font-semibold">Void {voidTarget.receiptNo}</h2>
            <p className="text-xs text-ink-muted">
              Marks sale void, restores stock, and adjusts daily summary.
            </p>
            <input
              type="text"
              autoFocus
              value={voidReason}
              onChange={(e) => setVoidReason(e.target.value)}
              placeholder="Reason for void"
              className="w-full h-11 px-3 rounded-md border border-border text-sm"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setVoidTarget(null)}
                className="h-11 px-4 rounded-md border border-border text-sm cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!voidReason.trim()}
                onClick={async () => {
                  try {
                    await voidSaleFromDashboard(voidTarget, user.uid, voidReason);
                    setNotice(`Voided ${voidTarget.receiptNo}.`);
                    setVoidTarget(null);
                  } catch (err) {
                    setError(err instanceof Error ? err.message : "Could not void sale.");
                  }
                }}
                className="h-11 px-4 rounded-md bg-danger text-white text-sm font-medium disabled:opacity-50 cursor-pointer"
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
