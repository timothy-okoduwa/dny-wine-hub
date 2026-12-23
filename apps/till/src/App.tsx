import { useCallback, useEffect, useState } from "react";
import {
  Boxes,
  Clock,
  CloudOff,
  Lock,
  LogOut,
  Package,
  Receipt,
  Settings,
  ShoppingCart,
  Users,
  Wifi,
  WifiOff,
  Wine,
  X,
} from "lucide-react";
import type { PaperWidth, ProductDoc } from "@dny/shared";
import { AuthProvider, useAuth } from "./context/AuthContext.js";
import { LoginScreen } from "./components/LoginScreen.js";
import { PinLockScreen } from "./components/PinLockScreen.js";
import { SellScreen } from "./components/SellScreen.js";
import { ReceiptsScreen } from "./components/ReceiptsScreen.js";
import { ShiftsScreen } from "./components/ShiftsScreen.js";
import { SettingsScreen } from "./components/SettingsScreen.js";
import { ProductsScreen } from "./components/ProductsScreen.js";
import { InventoryScreen } from "./components/InventoryScreen.js";
import { StaffAndTillsScreen } from "./components/StaffAndTillsScreen.js";
import { StockAdjustModal } from "./components/StockAdjustModal.js";
import {
  subscribeProductCosts,
  subscribeProducts,
  subscribeStockMovements,
  type StockMovementRecord,
} from "./lib/products.js";
import {
  subscribePendingSalesCount,
  subscribeSales,
  type CompletedSaleResult,
  type SaleRecord,
} from "./lib/sales.js";
import { subscribeShifts, type ShiftRecord } from "./lib/shifts.js";
import {
  DEFAULT_SHOP_SETTINGS,
  subscribeShopSettings,
  type ShopSettings,
} from "./lib/settings.js";
import { buildReceiptHtml, printReceiptHtml } from "./lib/receiptHtml.js";
import { getLocalTillConfig, saveLocalPrinterPrefs } from "./lib/tillConfig.js";
import { useOnlineStatus } from "./lib/useOnlineStatus.js";

type Tab = "sell" | "receipts" | "shifts" | "inventory" | "products" | "staff" | "settings";

function TillShell() {
  const { profile, loading, locked, lockScreen, logOut, tillId } = useAuth();
  const online = useOnlineStatus();

  const [tab, setTab] = useState<Tab>("sell");
  const [products, setProducts] = useState<ProductDoc[]>([]);
  const [sales, setSales] = useState<SaleRecord[]>([]);
  const [shifts, setShifts] = useState<ShiftRecord[]>([]);
  const [movements, setMovements] = useState<StockMovementRecord[]>([]);
  const [shopSettings, setShopSettings] = useState<ShopSettings>(DEFAULT_SHOP_SETTINGS);
  const [selectedPrinter, setSelectedPrinter] = useState("");
  const [paperWidth, setPaperWidth] = useState<PaperWidth>("80mm");
  const [autoPrint, setAutoPrint] = useState(true);
  const [fromCache, setFromCache] = useState(false);
  const [pendingSalesCount, setPendingSalesCount] = useState(0);
  const [costsById, setCostsById] = useState<Record<string, number>>({});
  const [adjustTarget, setAdjustTarget] = useState<ProductDoc | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);

  const isOwner = profile?.role === "owner";

  useEffect(() => {
    void getLocalTillConfig().then((cfg) => {
      setSelectedPrinter(cfg.selectedPrinter ?? "");
      if (cfg.paperWidth === "58mm" || cfg.paperWidth === "80mm") {
        setPaperWidth(cfg.paperWidth);
      }
      if (typeof cfg.autoPrint === "boolean") {
        setAutoPrint(cfg.autoPrint);
      }
    });
  }, []);

  useEffect(() => {
    if (!isOwner && tab === "staff") {
      setTab("sell");
    }
  }, [isOwner, tab]);

  const handleSyncError = useCallback((err: Error) => {
    setSyncError(err.message);
  }, []);

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    setTimeout(() => {
      setNotice((prev) => (prev === msg ? null : prev));
    }, 4500);
  }, []);

  useEffect(() => {
    if (!profile) return;
    const unsubProducts = subscribeProducts(
      (list, cached) => {
        setProducts(list);
        setFromCache(cached);
      },
      (err) => handleSyncError(err)
    );

    const unsubPending = subscribePendingSalesCount(
      profile.uid,
      profile.role === "owner",
      setPendingSalesCount
    );

    const unsubSales = subscribeSales(
      profile.uid,
      profile.role === "owner",
      setSales,
      handleSyncError
    );

    const unsubSettings = subscribeShopSettings(setShopSettings, handleSyncError);

    const unsubShifts = subscribeShifts(
      profile.uid,
      profile.role === "owner",
      setShifts,
      handleSyncError
    );

    const unsubMovements = subscribeStockMovements(setMovements, handleSyncError);

    let unsubCosts: (() => void) | null = null;
    if (profile.role === "owner") {
      unsubCosts = subscribeProductCosts(setCostsById, handleSyncError);
    } else {
      setCostsById({});
    }

    return () => {
      unsubProducts();
      unsubPending();
      unsubSales();
      unsubSettings();
      unsubShifts();
      unsubMovements();
      if (unsubCosts) unsubCosts();
    };
  }, [profile, handleSyncError]);

  const printCompletedSale = useCallback(
    async (res: CompletedSaleResult, isReprint: boolean) => {
      const html = buildReceiptHtml(
        {
          receiptNo: res.receiptNo,
          tillId,
          cashierName: res.cashierName,
          createdAt: res.createdAt,
          items: res.items.map((item) => ({
            name: item.name,
            packName: item.packName,
            qty: item.qty,
            price: item.unitPrice,
            lineTotal: item.qty * item.unitPrice,
          })),
          subtotal: res.subtotal,
          discount: res.discount,
          total: res.total,
          payments: res.payments,
          change: res.change,
          status: "completed",
          isReprint,
        },
        shopSettings,
        paperWidth
      );
      const printResult = await printReceiptHtml(html, selectedPrinter || undefined);
      if (!printResult.ok) {
        setSyncError(
          `Sale ${res.receiptNo} saved, but printing failed: ${printResult.error ?? "Unknown error"}. You can reprint from Receipts.`
        );
      } else if (isReprint) {
        showNotice(`Reprinted receipt ${res.receiptNo}.`);
      }
    },
    [tillId, shopSettings, paperWidth, selectedPrinter, showNotice]
  );

  const activeShiftId = shifts.find(
    (s) => s.cashierId === profile?.uid && s.status === "open"
  )?.id;

  if (loading) {
    return (
      <div className="min-h-full bg-canvas flex items-center justify-center text-sm text-ink-muted">
        Loading DNY Wine Hub...
      </div>
    );
  }

  if (!profile) {
    return <LoginScreen />;
  }

  if (locked) {
    return <PinLockScreen />;
  }

  return (
    <div className="min-h-full bg-canvas flex flex-col">
      {/* Top bar */}
      <header className="bg-surface border-b border-border px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-md bg-wine text-white flex items-center justify-center shrink-0 overflow-hidden">
            {shopSettings.logoUrl ? (
              <img src={shopSettings.logoUrl} alt="" className="w-full h-full object-cover" />
            ) : (
              <Wine className="w-5 h-5" />
            )}
          </div>
          <div>
            <div className="text-sm font-semibold text-ink leading-tight">
              {shopSettings.shopName}
            </div>
            <div className="text-xs text-ink-muted">
              Till {tillId} · {profile.name} ({profile.role})
            </div>
          </div>
        </div>

        <nav className="flex items-center gap-1.5" aria-label="Main navigation">
          <button
            type="button"
            onClick={() => setTab("sell")}
            className={`h-12 px-3.5 rounded-md text-sm font-medium inline-flex items-center gap-1.5 cursor-pointer ${
              tab === "sell"
                ? "bg-wine text-white"
                : "text-ink hover:bg-surface-muted"
            }`}
          >
            <ShoppingCart className="w-4 h-4" />
            Sell
          </button>
          <button
            type="button"
            onClick={() => setTab("receipts")}
            className={`h-12 px-3.5 rounded-md text-sm font-medium inline-flex items-center gap-1.5 cursor-pointer ${
              tab === "receipts"
                ? "bg-wine text-white"
                : "text-ink hover:bg-surface-muted"
            }`}
          >
            <Receipt className="w-4 h-4" />
            Receipts
          </button>
          <button
            type="button"
            onClick={() => setTab("shifts")}
            className={`h-12 px-3.5 rounded-md text-sm font-medium inline-flex items-center gap-1.5 cursor-pointer ${
              tab === "shifts"
                ? "bg-wine text-white"
                : "text-ink hover:bg-surface-muted"
            }`}
          >
            <Clock className="w-4 h-4" />
            Shifts
          </button>
          <button
            type="button"
            onClick={() => setTab("products")}
            className={`h-12 px-3.5 rounded-md text-sm font-medium inline-flex items-center gap-1.5 cursor-pointer ${
              tab === "products"
                ? "bg-wine text-white"
                : "text-ink hover:bg-surface-muted"
            }`}
          >
            <Package className="w-4 h-4" />
            Products
          </button>
          <button
            type="button"
            onClick={() => setTab("inventory")}
            className={`h-12 px-3.5 rounded-md text-sm font-medium inline-flex items-center gap-1.5 cursor-pointer ${
              tab === "inventory"
                ? "bg-wine text-white"
                : "text-ink hover:bg-surface-muted"
            }`}
          >
            <Boxes className="w-4 h-4" />
            Inventory
          </button>
          {isOwner && (
            <button
              type="button"
              onClick={() => setTab("staff")}
              className={`h-12 px-3.5 rounded-md text-sm font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                tab === "staff"
                  ? "bg-wine text-white"
                  : "text-ink hover:bg-surface-muted"
              }`}
            >
              <Users className="w-4 h-4" />
              Staff
            </button>
          )}
          <button
            type="button"
            onClick={() => setTab("settings")}
            className={`h-12 px-3.5 rounded-md text-sm font-medium inline-flex items-center gap-1.5 cursor-pointer ${
              tab === "settings"
                ? "bg-wine text-white"
                : "text-ink hover:bg-surface-muted"
            }`}
          >
            <Settings className="w-4 h-4" />
            Settings
          </button>
        </nav>

        <div className="flex items-center gap-2">
          {pendingSalesCount > 0 && (
            <div className="h-10 px-3 rounded-md text-xs font-medium inline-flex items-center gap-1.5 border bg-warn-soft text-warn border-warn/30 tabular-nums">
              <CloudOff className="w-3.5 h-3.5" />
              {pendingSalesCount} waiting to sync
            </div>
          )}

          <div
            className={`h-10 px-3 rounded-md text-xs font-medium inline-flex items-center gap-1.5 border ${
              online
                ? "bg-ok-soft text-ok border-ok/20"
                : "bg-warn-soft text-warn border-warn/20"
            }`}
          >
            {online ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
            {online ? (fromCache ? "Syncing..." : "Online") : "Offline"}
          </div>

          <button
            type="button"
            onClick={lockScreen}
            title="Lock till with PIN"
            className="h-12 px-3 rounded-md border border-border bg-surface hover:bg-surface-muted text-sm font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Lock className="w-4 h-4" />
            Lock
          </button>

          <button
            type="button"
            disabled={!online}
            onClick={() => void logOut()}
            title={online ? "Sign out" : "Switching users requires internet"}
            className="h-12 px-3 rounded-md border border-border bg-surface hover:bg-surface-muted disabled:opacity-50 text-sm font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            Sign out
          </button>
        </div>
      </header>

      {/* Alerts */}
      <div className="max-w-7xl w-full mx-auto px-4 pt-4 space-y-2">
        {syncError && (
          <div className="flex items-center justify-between gap-3 rounded-md border border-danger bg-danger-soft px-4 py-2.5 text-sm text-danger">
            <span>Sync error: {syncError}</span>
            <button
              type="button"
              onClick={() => setSyncError(null)}
              aria-label="Dismiss error"
              className="p-1 hover:bg-danger/10 rounded cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {notice && (
          <div className="flex items-center justify-between gap-3 rounded-md border border-ok/30 bg-ok-soft px-4 py-2.5 text-sm text-ok">
            <span>{notice}</span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              aria-label="Dismiss notice"
              className="p-1 hover:bg-ok/10 rounded cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {/* Main content */}
      <main className="flex-1 max-w-7xl w-full mx-auto p-4 pb-8">
        {tab === "sell" && (
          <SellScreen
            products={products}
            cashierId={profile.uid}
            cashierName={profile.name}
            shiftId={activeShiftId}
            onSaleCompleted={(res) => {
              showNotice(`Sale ${res.receiptNo} recorded.`);
              if (autoPrint && window.tillApi) {
                void printCompletedSale(res, false);
              }
            }}
            onReprintSale={(res) => {
              void printCompletedSale(res, true);
            }}
            onSyncError={handleSyncError}
            onNotice={showNotice}
          />
        )}

        {tab === "receipts" && (
          <ReceiptsScreen
            sales={sales}
            settings={shopSettings}
            paperWidth={paperWidth}
            selectedPrinter={selectedPrinter || undefined}
            isOwner={isOwner}
            ownerUid={profile.uid}
            onNotice={showNotice}
            onError={setSyncError}
          />
        )}

        {tab === "shifts" && (
          <ShiftsScreen
            shifts={shifts}
            sales={sales}
            currentUserId={profile.uid}
            currentUserName={profile.name}
            tillId={tillId}
            isOwner={isOwner}
            onNotice={showNotice}
            onSyncError={handleSyncError}
          />
        )}

        {tab === "settings" && (
          <SettingsScreen
            settings={shopSettings}
            isOwner={isOwner}
            ownerUid={profile.uid}
            tillId={tillId}
            staffName={profile.name}
            selectedPrinter={selectedPrinter}
            paperWidth={paperWidth}
            autoPrint={autoPrint}
            onSavePrinterPrefs={async (prefs) => {
              await saveLocalPrinterPrefs(prefs);
              setSelectedPrinter(prefs.selectedPrinter);
              setPaperWidth(prefs.paperWidth);
              setAutoPrint(prefs.autoPrint);
            }}
            onNotice={showNotice}
            onError={setSyncError}
          />
        )}

        {tab === "products" && (
          <ProductsScreen
            products={products}
            costsById={costsById}
            ownerUid={profile.uid}
            isOwner={isOwner}
            onAdjustStock={(p) => setAdjustTarget(p)}
            onMessage={showNotice}
            onSyncError={handleSyncError}
          />
        )}

        {tab === "inventory" && (
          <InventoryScreen
            products={products}
            movements={movements}
            isOwner={isOwner}
            onQuickRestock={(p) => setAdjustTarget(p)}
          />
        )}

        {tab === "staff" && isOwner && (
          <StaffAndTillsScreen onMessage={showNotice} onSyncError={handleSyncError} />
        )}
      </main>

      {adjustTarget && (
        <StockAdjustModal
          product={adjustTarget}
          ownerUid={profile.uid}
          isOwner={isOwner}
          onClose={() => setAdjustTarget(null)}
          onSyncError={handleSyncError}
          onSaved={showNotice}
        />
      )}
    </div>
  );
}

export function App() {
  return (
    <AuthProvider>
      <TillShell />
    </AuthProvider>
  );
}
