import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  AlertTriangle,
  Barcode,
  Camera,
  CheckCircle2,
  Minus,
  PauseCircle,
  PlayCircle,
  Plus,
  Printer,
  Search,
  Trash2,
  X,
} from "lucide-react";
import {
  formatNaira,
  nairaToKobo,
  sumKobo,
  type ProductDoc,
  type ProductPack,
  type SalePayment,
} from "@dny/shared";
import {
  completeSaleOfflineFirst,
  type CartItem,
  type CompletedSaleResult,
} from "../lib/sales.js";
import { CameraScannerModal } from "./CameraScannerModal.js";
import { PaymentModal } from "./PaymentModal.js";

interface HeldSale {
  id: string;
  label: string;
  heldAt: string;
  items: CartItem[];
  discountNaira: string;
}

const HELD_SALES_KEY = "dny_held_sales_v1";
const ACTIVE_CART_KEY = "dny_active_cart_v1";

function loadActiveCart(): { items: CartItem[]; discountNaira: string } {
  try {
    const raw = localStorage.getItem(ACTIVE_CART_KEY);
    if (!raw) return { items: [], discountNaira: "" };
    const parsed = JSON.parse(raw) as { items?: CartItem[]; discountNaira?: string };
    return {
      items: Array.isArray(parsed.items) ? parsed.items : [],
      discountNaira: typeof parsed.discountNaira === "string" ? parsed.discountNaira : "",
    };
  } catch {
    return { items: [], discountNaira: "" };
  }
}

function saveActiveCart(items: CartItem[], discountNaira: string): void {
  try {
    localStorage.setItem(ACTIVE_CART_KEY, JSON.stringify({ items, discountNaira }));
  } catch {
    // ignore storage quota errors
  }
}

function loadHeldSales(): HeldSale[] {
  try {
    const raw = localStorage.getItem(HELD_SALES_KEY);
    return raw ? (JSON.parse(raw) as HeldSale[]) : [];
  } catch {
    return [];
  }
}

function saveHeldSales(list: HeldSale[]): void {
  localStorage.setItem(HELD_SALES_KEY, JSON.stringify(list));
}

interface SellScreenProps {
  products: ProductDoc[];
  cashierId: string;
  cashierName: string;
  shiftId?: string;
  onSaleCompleted: (result: CompletedSaleResult) => void;
  onReprintSale: (result: CompletedSaleResult) => void;
  onSyncError: (err: Error) => void;
  onNotice: (msg: string) => void;
}

export function SellScreen({
  products,
  cashierId,
  cashierName,
  shiftId,
  onSaleCompleted,
  onReprintSale,
  onSyncError,
  onNotice,
}: SellScreenProps) {
  const barcodeInputRef = useRef<HTMLInputElement | null>(null);
  const [barcodeValue, setBarcodeValue] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("All");
  const [cart, setCart] = useState<CartItem[]>(() => loadActiveCart().items);
  const [discountNaira, setDiscountNaira] = useState<string>(
    () => loadActiveCart().discountNaira
  );
  const [heldSales, setHeldSales] = useState<HeldSale[]>(() => loadHeldSales());

  // Persist active cart across tab switches and app restarts so scanned items are never lost.
  useEffect(() => {
    saveActiveCart(cart, discountNaira);
  }, [cart, discountNaira]);

  const [paymentOpen, setPaymentOpen] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [heldOpen, setHeldOpen] = useState(false);
  const [lastCompleted, setLastCompleted] = useState<CompletedSaleResult | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);

  const activeProducts = useMemo(() => products.filter((p) => p.active), [products]);

  const categories = useMemo(() => {
    const byKey = new Map<string, string>();
    for (const p of activeProducts) {
      const trimmed = p.category.trim();
      if (!trimmed) continue;
      const key = trimmed.toLowerCase();
      const existing = byKey.get(key);
      // Prefer a label that starts with an uppercase letter (e.g. "Beer" over "beer").
      if (
        !existing ||
        (existing[0] === existing[0]?.toLowerCase() && trimmed[0] === trimmed[0]?.toUpperCase())
      ) {
        byKey.set(key, trimmed);
      }
    }
    return ["All", ...Array.from(byKey.values()).sort((a, b) => a.localeCompare(b))];
  }, [activeProducts]);

  // Fast lookup map for USB scanner / camera barcode scans (single + pack barcodes).
  const barcodeIndex = useMemo(() => {
    const map = new Map<string, { product: ProductDoc; pack?: ProductPack }>();
    for (const p of activeProducts) {
      if (p.barcode.trim()) {
        map.set(p.barcode.trim(), { product: p });
      }
      for (const pk of p.packs) {
        if (pk.barcode.trim()) {
          map.set(pk.barcode.trim(), { product: p, pack: pk });
        }
      }
    }
    return map;
  }, [activeProducts]);

  const filteredProducts = useMemo(() => {
    const term = searchQuery.trim().toLowerCase();
    const catKey = selectedCategory.trim().toLowerCase();
    return activeProducts
      .filter((p) =>
        selectedCategory === "All"
          ? true
          : p.category.trim().toLowerCase() === catKey
      )
      .filter((p) => {
        if (!term) return true;
        return (
          p.name.toLowerCase().includes(term) ||
          p.category.toLowerCase().includes(term) ||
          p.barcode.toLowerCase().includes(term)
        );
      });
  }, [activeProducts, selectedCategory, searchQuery]);

  const subtotal = useMemo(
    () => sumKobo(cart.map((i) => i.qty * i.unitPrice)),
    [cart]
  );

  const discountKobo = useMemo(() => {
    if (!discountNaira.trim()) return 0;
    try {
      const k = nairaToKobo(discountNaira);
      return Math.min(Math.max(0, k), subtotal);
    } catch {
      return 0;
    }
  }, [discountNaira, subtotal]);

  const totalKobo = Math.max(0, subtotal - discountKobo);

  const hasOutOfStockItem = useMemo(
    () => cart.some((item) => item.currentStock < item.qty * item.unitsPerQty),
    [cart]
  );

  const focusBarcode = useCallback(() => {
    barcodeInputRef.current?.focus();
    barcodeInputRef.current?.select();
  }, []);

  useEffect(() => {
    focusBarcode();
  }, [focusBarcode]);

  const addToCart = useCallback(
    (product: ProductDoc, pack?: ProductPack) => {
      setScanError(null);
      setLastCompleted(null);
      const key = `${product.id}:${pack ? pack.name : "single"}`;
      const unitsPerQty = pack ? pack.units : 1;
      const unitPrice = pack ? pack.price : product.sellPrice;

      if (product.stock <= 0) {
        onNotice(
          `Warning: ${product.name} shows ${product.stock} in stock. Added anyway and flagged for owner.`
        );
      }

      setCart((prev) => {
        const idx = prev.findIndex((i) => i.key === key);
        if (idx >= 0) {
          const next = [...prev];
          const existing = next[idx]!;
          next[idx] = { ...existing, qty: existing.qty + 1, currentStock: product.stock };
          return next;
        }
        return [
          ...prev,
          {
            key,
            productId: product.id,
            name: product.name,
            packName: pack?.name,
            unitsPerQty,
            qty: 1,
            unitPrice,
            currentStock: product.stock,
          },
        ];
      });
    },
    [onNotice]
  );

  const handleBarcodeLookup = useCallback(
    (rawCode: string) => {
      const code = rawCode.trim();
      if (!code) return;
      const match = barcodeIndex.get(code);
      if (!match) {
        setScanError(`No product found for barcode "${code}".`);
        setBarcodeValue("");
        focusBarcode();
        return;
      }
      addToCart(match.product, match.pack);
      setBarcodeValue("");
      focusBarcode();
    },
    [barcodeIndex, addToCart, focusBarcode]
  );

  function handleBarcodeSubmit(e: FormEvent) {
    e.preventDefault();
    handleBarcodeLookup(barcodeValue);
  }

  function updateQty(key: string, delta: number) {
    setCart((prev) =>
      prev
        .map((item) => (item.key === key ? { ...item, qty: item.qty + delta } : item))
        .filter((item) => item.qty > 0)
    );
  }

  function removeItem(key: string) {
    setCart((prev) => prev.filter((item) => item.key !== key));
  }

  const clearCart = useCallback(() => {
    setCart([]);
    setDiscountNaira("");
    setScanError(null);
    focusBarcode();
  }, [focusBarcode]);

  const holdCurrentSale = useCallback(() => {
    if (cart.length === 0) return;
    const held: HeldSale = {
      id: `hold-${Date.now()}`,
      label: `${cart.length} item${cart.length === 1 ? "" : "s"} · ${formatNaira(totalKobo)}`,
      heldAt: new Date().toLocaleTimeString("en-NG", { hour: "2-digit", minute: "2-digit" }),
      items: cart,
      discountNaira,
    };
    const next = [held, ...heldSales];
    setHeldSales(next);
    saveHeldSales(next);
    clearCart();
    onNotice(`Sale held (${held.label}). Press F7 to resume.`);
  }, [cart, totalKobo, discountNaira, heldSales, clearCart, onNotice]);

  function resumeHeldSale(held: HeldSale) {
    setCart(held.items);
    setDiscountNaira(held.discountNaira);
    const next = heldSales.filter((h) => h.id !== held.id);
    setHeldSales(next);
    saveHeldSales(next);
    setHeldOpen(false);
    focusBarcode();
  }

  async function handleConfirmPayment(payments: SalePayment[], changeKobo: number) {
    const result = await completeSaleOfflineFirst({
      items: cart,
      subtotal,
      discount: discountKobo,
      total: totalKobo,
      payments,
      change: changeKobo,
      cashierId,
      cashierName,
      shiftId,
      onSyncError,
    });

    setPaymentOpen(false);
    setLastCompleted(result);
    setCart([]);
    setDiscountNaira("");
    onSaleCompleted(result);
    focusBarcode();
  }

  // Keyboard shortcuts: F2 or / (barcode), F4 (pay), F6 (hold), F7 (resume), F8 (clear)
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (paymentOpen || cameraOpen || heldOpen) return;

      if (e.key === "F2" || (e.key === "/" && document.activeElement?.tagName !== "INPUT")) {
        e.preventDefault();
        focusBarcode();
      } else if (e.key === "F4" && cart.length > 0) {
        e.preventDefault();
        setPaymentOpen(true);
      } else if (e.key === "F6" && cart.length > 0) {
        e.preventDefault();
        holdCurrentSale();
      } else if (e.key === "F7") {
        e.preventDefault();
        setHeldOpen(true);
      } else if (e.key === "F8" && cart.length > 0) {
        e.preventDefault();
        clearCart();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [paymentOpen, cameraOpen, heldOpen, cart.length, focusBarcode, holdCurrentSale, clearCart]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
      {/* Left: scanner, search, category tiles, product grid */}
      <div className="lg:col-span-7 xl:col-span-8 space-y-3">
        {/* Always-focused barcode bar + camera button */}
        <form onSubmit={handleBarcodeSubmit} className="flex gap-2">
          <div className="relative flex-1">
            <Barcode className="w-5 h-5 text-wine absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              ref={barcodeInputRef}
              type="text"
              value={barcodeValue}
              onChange={(e) => setBarcodeValue(e.target.value)}
              placeholder="Scan barcode or type code + Enter (F2)"
              aria-label="Barcode scanner input"
              className="w-full h-14 pl-11 pr-4 rounded-md border-2 border-wine bg-surface text-ink text-base font-mono"
            />
          </div>
          <button
            type="button"
            onClick={() => setCameraOpen(true)}
            title="Scan barcode with camera"
            className="h-14 px-4 rounded-md border border-border bg-surface hover:bg-wine-soft hover:text-wine hover:border-wine text-sm font-medium inline-flex items-center gap-2 shrink-0 cursor-pointer"
          >
            <Camera className="w-5 h-5" />
            <span className="hidden sm:inline">Camera</span>
          </button>
        </form>

        {scanError && (
          <div className="flex items-center justify-between gap-2 rounded-md border border-danger bg-danger-soft px-3 py-2 text-sm text-danger">
            <span>{scanError}</span>
            <button
              type="button"
              onClick={() => setScanError(null)}
              className="p-1 rounded hover:bg-danger/10 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Search by name */}
        <div className="relative">
          <Search className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search products by name..."
            className="w-full h-12 pl-10 pr-4 rounded-md border border-border bg-surface text-sm text-ink"
          />
        </div>

        {/* Category tiles */}
        <div className="flex flex-wrap gap-2">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`h-12 px-4 rounded-md border text-sm font-medium cursor-pointer ${
                selectedCategory === cat
                  ? "bg-wine text-white border-wine"
                  : "bg-surface text-ink border-border hover:bg-surface-muted"
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        {/* Product tiles */}
        {filteredProducts.length === 0 ? (
          <div className="bg-surface border border-border rounded-lg p-8 text-center text-sm text-ink-muted">
            No products match this filter.
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-2.5">
            {filteredProducts.map((p) => {
              const out = p.stock <= 0;
              const low = p.stock > 0 && p.stock <= p.lowStockAt;
              return (
                <div
                  key={p.id}
                  className="bg-surface border border-border rounded-lg p-3 flex flex-col justify-between gap-2"
                >
                  <button
                    type="button"
                    onClick={() => addToCart(p)}
                    className="text-left flex-1 cursor-pointer group"
                  >
                    <div className="font-medium text-sm text-ink group-hover:text-wine leading-snug">
                      {p.name}
                    </div>
                    <div className="text-xs text-ink-muted mt-0.5">
                      {p.size || p.category}
                    </div>
                    <div className="mt-2 flex items-baseline justify-between gap-1">
                      <span className="text-base font-bold text-ink tabular-nums">
                        {formatNaira(p.sellPrice)}
                      </span>
                      <span
                        className={`text-xs font-medium tabular-nums ${
                          out ? "text-danger" : low ? "text-warn" : "text-ok"
                        }`}
                      >
                        {out ? "0 left" : `${p.stock} left`}
                      </span>
                    </div>
                  </button>

                  {p.packs.length > 0 && (
                    <div className="flex flex-wrap gap-1 pt-2 border-t border-border">
                      {p.packs.map((pk) => (
                        <button
                          key={pk.name}
                          type="button"
                          onClick={() => addToCart(p, pk)}
                          className="h-9 px-2 rounded bg-canvas hover:bg-wine-soft hover:text-wine border border-border text-xs font-medium tabular-nums cursor-pointer"
                        >
                          {pk.name} · {formatNaira(pk.price)}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Right: Cart & Total */}
      <div className="lg:col-span-5 xl:col-span-4 bg-surface border border-border rounded-lg flex flex-col lg:sticky lg:top-4 max-h-[calc(100vh-110px)]">
        <div className="px-4 py-3 border-b border-border flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-ink">
            Cart ({cart.reduce((acc, i) => acc + i.qty, 0)})
          </h2>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setHeldOpen(true)}
              className="h-10 px-2.5 rounded-md border border-border bg-surface hover:bg-surface-muted text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
            >
              <PlayCircle className="w-3.5 h-3.5" />
              Held ({heldSales.length})
            </button>
            <button
              type="button"
              disabled={cart.length === 0}
              onClick={holdCurrentSale}
              title="Hold sale (F6)"
              className="h-10 px-2.5 rounded-md border border-border bg-surface hover:bg-surface-muted disabled:opacity-40 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
            >
              <PauseCircle className="w-3.5 h-3.5" />
              Hold
            </button>
          </div>
        </div>

        {/* Last completed sale confirmation */}
        {lastCompleted && cart.length === 0 && (
          <div className="m-4 rounded-lg border border-ok/30 bg-ok-soft p-4 text-ok space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-semibold">
                <CheckCircle2 className="w-5 h-5" />
                Sale saved · {lastCompleted.receiptNo}
              </div>
              <button
                type="button"
                onClick={() => onReprintSale(lastCompleted)}
                className="h-9 px-3 rounded-md border border-ok/30 bg-white text-ok hover:bg-ok-soft text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                Reprint
              </button>
            </div>
            <div className="text-sm tabular-nums">
              Total: {formatNaira(lastCompleted.total)}
              {lastCompleted.change > 0 && ` · Change: ${formatNaira(lastCompleted.change)}`}
            </div>
            {lastCompleted.hasOutOfStockItem && (
              <div className="text-xs text-warn pt-0.5">
                Flagged for owner: sold item with insufficient recorded stock.
              </div>
            )}
          </div>
        )}

        {/* Cart lines */}
        <div className="flex-1 overflow-y-auto divide-y divide-border min-h-[160px]">
          {cart.length === 0 ? (
            <div className="p-8 text-center text-sm text-ink-muted">
              Scan a barcode or tap a product to start a sale.
            </div>
          ) : (
            cart.map((item) => {
              const out = item.currentStock < item.qty * item.unitsPerQty;
              return (
                <div key={item.key} className="px-4 py-3 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-medium text-sm text-ink leading-snug">
                        {item.name}
                      </div>
                      <div className="text-xs text-ink-muted tabular-nums">
                        {item.packName ? `${item.packName} · ` : ""}
                        {formatNaira(item.unitPrice)} each
                      </div>
                      {out && (
                        <div className="inline-flex items-center gap-1 text-xs text-warn mt-0.5">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          Low/zero stock ({item.currentStock} left)
                        </div>
                      )}
                    </div>
                    <div className="text-sm font-semibold text-ink tabular-nums shrink-0">
                      {formatNaira(item.qty * item.unitPrice)}
                    </div>
                  </div>

                  <div className="flex items-center justify-between">
                    <div className="inline-flex items-center border border-border rounded-md overflow-hidden">
                      <button
                        type="button"
                        onClick={() => updateQty(item.key, -1)}
                        aria-label="Decrease quantity"
                        className="w-11 h-10 bg-surface hover:bg-surface-muted flex items-center justify-center cursor-pointer"
                      >
                        <Minus className="w-4 h-4" />
                      </button>
                      <span className="w-10 text-center text-sm font-semibold tabular-nums">
                        {item.qty}
                      </span>
                      <button
                        type="button"
                        onClick={() => updateQty(item.key, 1)}
                        aria-label="Increase quantity"
                        className="w-11 h-10 bg-surface hover:bg-surface-muted flex items-center justify-center cursor-pointer"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeItem(item.key)}
                      aria-label="Remove item"
                      className="w-10 h-10 rounded-md text-danger hover:bg-danger-soft flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Summary & LARGE TOTAL */}
        <div className="p-4 border-t border-border bg-canvas space-y-3 rounded-b-lg">
          <div className="flex items-center justify-between text-sm text-ink-muted">
            <span>Subtotal</span>
            <span className="tabular-nums font-medium text-ink">
              {formatNaira(subtotal)}
            </span>
          </div>

          <div className="flex items-center justify-between gap-3 text-sm">
            <label htmlFor="discount-input" className="text-ink-muted">
              Discount (₦)
            </label>
            <input
              id="discount-input"
              type="text"
              inputMode="decimal"
              value={discountNaira}
              onChange={(e) => setDiscountNaira(e.target.value)}
              placeholder="0"
              className="w-32 h-10 px-3 rounded-md border border-border bg-surface text-right tabular-nums text-sm"
            />
          </div>

          <div className="flex items-baseline justify-between pt-2 border-t border-border">
            <span className="text-base font-semibold text-ink">Total</span>
            <span className="text-4xl font-bold text-wine tabular-nums tracking-tight">
              {formatNaira(totalKobo)}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              disabled={cart.length === 0}
              onClick={clearCart}
              className="h-14 rounded-md border border-border bg-surface hover:bg-surface-muted disabled:opacity-40 text-sm font-medium cursor-pointer"
            >
              Clear (F8)
            </button>
            <button
              type="button"
              disabled={cart.length === 0}
              onClick={() => setPaymentOpen(true)}
              className="col-span-2 h-14 rounded-md bg-wine hover:bg-wine-hover disabled:opacity-40 text-white text-lg font-semibold cursor-pointer"
            >
              Pay (F4)
            </button>
          </div>
        </div>
      </div>

      {paymentOpen && (
        <PaymentModal
          totalKobo={totalKobo}
          hasOutOfStockItem={hasOutOfStockItem}
          onConfirm={handleConfirmPayment}
          onClose={() => {
            setPaymentOpen(false);
            focusBarcode();
          }}
        />
      )}

      {cameraOpen && (
        <CameraScannerModal
          onDetected={(code) => {
            setCameraOpen(false);
            handleBarcodeLookup(code);
          }}
          onClose={() => {
            setCameraOpen(false);
            focusBarcode();
          }}
        />
      )}

      {heldOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-surface border border-border rounded-lg p-5">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-lg font-semibold text-ink">Held sales</h2>
              <button
                type="button"
                onClick={() => setHeldOpen(false)}
                className="w-10 h-10 rounded-md hover:bg-surface-muted flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {heldSales.length === 0 ? (
              <p className="text-sm text-ink-muted py-4 text-center">No held sales.</p>
            ) : (
              <div className="space-y-2">
                {heldSales.map((h) => (
                  <div
                    key={h.id}
                    className="flex items-center justify-between gap-2 rounded-md border border-border p-3"
                  >
                    <div>
                      <div className="text-sm font-medium text-ink">{h.label}</div>
                      <div className="text-xs text-ink-muted">Held at {h.heldAt}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => resumeHeldSale(h)}
                      className="h-10 px-3 rounded-md bg-wine text-white text-xs font-medium cursor-pointer"
                    >
                      Resume
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
