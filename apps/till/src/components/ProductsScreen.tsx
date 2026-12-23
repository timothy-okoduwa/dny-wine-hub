import { useMemo, useState, type ChangeEvent, type FormEvent } from "react";
import {
  Camera,
  Edit3,
  PackagePlus,
  Plus,
  Search,
  Tag,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { CameraScannerModal } from "./CameraScannerModal.js";
import {
  formatNaira,
  koboToNaira,
  nairaToKobo,
  type ProductDoc,
  type ProductPack,
} from "@dny/shared";
import {
  batchImportProducts,
  saveProduct,
  updateProductPrice,
} from "../lib/products.js";
import { parseProductsCsv, type ParsedCsvRow } from "../lib/csv.js";

interface ProductsScreenProps {
  products: ProductDoc[];
  costsById: Record<string, number>;
  ownerUid: string;
  isOwner: boolean;
  onAdjustStock: (product: ProductDoc) => void;
  onMessage: (msg: string) => void;
  onSyncError: (err: Error) => void;
}

interface PackDraft {
  name: string;
  barcode: string;
  units: string;
  priceNaira: string;
}

export function ProductsScreen({
  products,
  costsById,
  ownerUid,
  isOwner,
  onAdjustStock,
  onMessage,
  onSyncError,
}: ProductsScreenProps) {
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [showInactive, setShowInactive] = useState(false);

  const [editing, setEditing] = useState<ProductDoc | "new" | null>(null);
  const [priceModalProduct, setPriceModalProduct] = useState<ProductDoc | null>(null);
  const [priceDraft, setPriceDraft] = useState("");
  const [csvOpen, setCsvOpen] = useState(false);

  const categories = useMemo(() => {
    const byKey = new Map<string, string>();
    for (const p of products) {
      const trimmed = p.category.trim();
      if (!trimmed) continue;
      const key = trimmed.toLowerCase();
      const existing = byKey.get(key);
      if (
        !existing ||
        (existing[0] === existing[0]?.toLowerCase() && trimmed[0] === trimmed[0]?.toUpperCase())
      ) {
        byKey.set(key, trimmed);
      }
    }
    return Array.from(byKey.values()).sort((a, b) => a.localeCompare(b));
  }, [products]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    const catKey = categoryFilter.trim().toLowerCase();
    return products
      .filter((p) => (showInactive ? true : p.active))
      .filter((p) =>
        categoryFilter === "all" ? true : p.category.trim().toLowerCase() === catKey
      )
      .filter((p) => {
        if (!term) return true;
        return (
          p.name.toLowerCase().includes(term) ||
          p.barcode.toLowerCase().includes(term) ||
          p.category.toLowerCase().includes(term) ||
          p.packs.some((pk) => pk.barcode.toLowerCase().includes(term))
        );
      });
  }, [products, search, categoryFilter, showInactive]);

  function openQuickPrice(p: ProductDoc) {
    setPriceModalProduct(p);
    setPriceDraft(String(koboToNaira(p.sellPrice)));
  }

  function submitQuickPrice(e: FormEvent) {
    e.preventDefault();
    if (!priceModalProduct) return;
    try {
      const kobo = nairaToKobo(priceDraft);
      updateProductPrice(priceModalProduct.id, kobo, onSyncError);
      onMessage(`Updated price for ${priceModalProduct.name} to ${formatNaira(kobo)}.`);
      setPriceModalProduct(null);
    } catch (err) {
      onSyncError(err instanceof Error ? err : new Error("Invalid price"));
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-ink">Products</h1>
          <p className="text-sm text-ink-muted">
            Manage catalog, packs/cases, sell prices, and owner-only cost prices.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {isOwner && (
            <button
              type="button"
              onClick={() => setCsvOpen(true)}
              className="h-12 px-4 rounded-md border border-border bg-surface hover:bg-surface-muted text-sm font-medium inline-flex items-center gap-2 cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              Import CSV
            </button>
          )}
          <button
            type="button"
            onClick={() => setEditing("new")}
            className="h-12 px-4 rounded-md bg-wine hover:bg-wine-hover text-white text-sm font-medium inline-flex items-center gap-2 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Add product
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, category, or barcode..."
            className="w-full h-12 pl-10 pr-4 rounded-md border border-border bg-surface text-ink text-sm"
          />
        </div>

        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="h-12 px-3 rounded-md border border-border bg-surface text-ink text-sm"
        >
          <option value="all">All categories</option>
          {categories.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>

        <label className="h-12 px-3 rounded-md border border-border bg-surface text-sm text-ink inline-flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={showInactive}
            onChange={(e) => setShowInactive(e.target.checked)}
            className="w-4 h-4 accent-wine"
          />
          Show inactive
        </label>
      </div>

      <div className="bg-surface border border-border rounded-lg overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-8 text-center text-sm text-ink-muted">
            No products found. Add your first product or import a CSV.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left border-collapse">
              <thead className="bg-surface-muted border-b border-border text-ink-muted">
                <tr>
                  <th className="py-3 px-4 font-medium">Product</th>
                  <th className="py-3 px-4 font-medium">Category</th>
                  <th className="py-3 px-4 font-medium text-right">Sell price</th>
                  {isOwner && <th className="py-3 px-4 font-medium text-right">Cost</th>}
                  <th className="py-3 px-4 font-medium text-right">Stock</th>
                  <th className="py-3 px-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filtered.map((p) => {
                  const cost = costsById[p.id];
                  const isOut = p.stock <= 0;
                  const isLow = p.stock > 0 && p.stock <= p.lowStockAt;
                  return (
                    <tr key={p.id} className={`hover:bg-canvas ${!p.active ? "opacity-60" : ""}`}>
                      <td className="py-3 px-4">
                        <div className="font-medium text-ink">
                          {p.name}
                          {!p.active && (
                            <span className="ml-2 px-1.5 py-0.5 text-xs rounded bg-surface-muted text-ink-muted">
                              Inactive
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-ink-muted">
                          {[p.size, p.barcode || "No barcode"].filter(Boolean).join(" · ")}
                          {p.packs.length > 0 && ` · ${p.packs.map((pk) => pk.name).join(", ")}`}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-ink-muted">{p.category}</td>
                      <td className="py-3 px-4 text-right font-semibold tabular-nums text-ink">
                        {formatNaira(p.sellPrice)}
                      </td>
                      {isOwner && (
                        <td className="py-3 px-4 text-right tabular-nums text-ink-muted">
                          {typeof cost === "number" ? formatNaira(cost) : "—"}
                        </td>
                      )}
                      <td
                        className={`py-3 px-4 text-right font-semibold tabular-nums ${
                          isOut ? "text-danger" : isLow ? "text-warn" : "text-ink"
                        }`}
                      >
                        {p.stock}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center justify-end gap-1.5">
                          {isOwner && (
                            <button
                              type="button"
                              onClick={() => openQuickPrice(p)}
                              title="Change price"
                              className="h-10 px-2.5 rounded-md border border-border bg-surface hover:bg-surface-muted text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Tag className="w-3.5 h-3.5" />
                              Price
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onAdjustStock(p)}
                            title={isOwner ? "Restock / breakage / correction" : "Restock"}
                            className="h-10 px-2.5 rounded-md border border-border bg-surface hover:bg-surface-muted text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                          >
                            <PackagePlus className="w-3.5 h-3.5" />
                            {isOwner ? "Stock" : "Restock"}
                          </button>
                          {isOwner && (
                            <button
                              type="button"
                              onClick={() => setEditing(p)}
                              title="Edit product"
                              className="h-10 px-2.5 rounded-md border border-border bg-surface hover:bg-wine-soft hover:text-wine hover:border-wine text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              Edit
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {editing && (
        <ProductFormModal
          product={editing === "new" ? null : editing}
          existingCost={editing === "new" ? undefined : costsById[editing.id]}
          existingCategories={categories}
          ownerUid={ownerUid}
          isOwner={isOwner}
          onClose={() => setEditing(null)}
          onSaved={onMessage}
          onSyncError={onSyncError}
        />
      )}

      {priceModalProduct && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-surface border border-border rounded-lg p-6">
            <h2 className="text-lg font-semibold text-ink mb-1">Change sell price</h2>
            <p className="text-sm text-ink-muted mb-4">{priceModalProduct.name}</p>
            <form onSubmit={submitQuickPrice} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-ink mb-1">
                  New sell price (₦)
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  required
                  autoFocus
                  value={priceDraft}
                  onChange={(e) => setPriceDraft(e.target.value)}
                  className="w-full h-12 px-3 rounded-md border border-border bg-surface text-ink text-lg font-semibold tabular-nums"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPriceModalProduct(null)}
                  className="h-12 px-4 rounded-md border border-border hover:bg-surface-muted text-sm font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="h-12 px-5 rounded-md bg-wine hover:bg-wine-hover text-white text-sm font-medium cursor-pointer"
                >
                  Update price
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {csvOpen && (
        <CsvImportModal
          ownerUid={ownerUid}
          onClose={() => setCsvOpen(false)}
          onImported={onMessage}
          onSyncError={onSyncError}
        />
      )}
    </div>
  );
}

function ProductFormModal({
  product,
  existingCost,
  existingCategories,
  ownerUid,
  isOwner,
  onClose,
  onSaved,
  onSyncError,
}: {
  product: ProductDoc | null;
  existingCost?: number;
  existingCategories: string[];
  ownerUid: string;
  isOwner: boolean;
  onClose: () => void;
  onSaved: (msg: string) => void;
  onSyncError: (err: Error) => void;
}) {
  const [name, setName] = useState(product?.name ?? "");
  const [category, setCategory] = useState(product?.category ?? "");
  const [size, setSize] = useState(product?.size ?? "");
  const [barcode, setBarcode] = useState(product?.barcode ?? "");
  const [sellNaira, setSellNaira] = useState(
    product ? String(koboToNaira(product.sellPrice)) : ""
  );
  const [costNaira, setCostNaira] = useState(
    typeof existingCost === "number" ? String(koboToNaira(existingCost)) : ""
  );
  const [stock, setStock] = useState(product ? String(product.stock) : "0");
  const [lowStockAt, setLowStockAt] = useState(product ? String(product.lowStockAt) : "6");
  const [active, setActive] = useState(product ? product.active : true);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [packs, setPacks] = useState<PackDraft[]>(
    product?.packs.map((pk) => ({
      name: pk.name,
      barcode: pk.barcode,
      units: String(pk.units),
      priceNaira: String(koboToNaira(pk.price)),
    })) ?? []
  );
  const [error, setError] = useState<string | null>(null);

  function addPack() {
    setPacks((prev) => [...prev, { name: "", barcode: "", units: "6", priceNaira: "" }]);
  }

  function removePack(index: number) {
    setPacks((prev) => prev.filter((_, i) => i !== index));
  }

  function updatePack(index: number, patch: Partial<PackDraft>) {
    setPacks((prev) => prev.map((pk, i) => (i === index ? { ...pk, ...patch } : pk)));
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    try {
      const sellPrice = nairaToKobo(sellNaira);
      const costPrice = isOwner && costNaira.trim() ? nairaToKobo(costNaira) : undefined;
      const parsedStock = Number.parseInt(stock, 10);
      const parsedLow = Number.parseInt(lowStockAt, 10);

      if (!Number.isFinite(parsedStock) || !Number.isFinite(parsedLow) || parsedLow < 0) {
        setError("Stock and low-stock threshold must be whole numbers.");
        return;
      }

      const normalizedPacks: ProductPack[] = packs
        .filter((pk) => pk.name.trim() && pk.priceNaira.trim())
        .map((pk) => ({
          name: pk.name.trim(),
          barcode: pk.barcode.trim(),
          units: Math.max(1, Number.parseInt(pk.units || "1", 10) || 1),
          price: nairaToKobo(pk.priceNaira),
        }));

      const trimmedCategory = (category.trim() || "Uncategorized");
      const matchedExisting = existingCategories.find(
        (c) => c.toLowerCase() === trimmedCategory.toLowerCase()
      );
      const canonicalCategory = matchedExisting ?? trimmedCategory;

      saveProduct(
        {
          id: product?.id,
          name,
          category: canonicalCategory,
          size,
          barcode,
          sellPrice,
          costPrice,
          stock: parsedStock,
          lowStockAt: parsedLow,
          packs: normalizedPacks,
          active,
        },
        ownerUid,
        product === null,
        onSyncError
      );

      onSaved(product ? `Saved changes to ${name.trim()}.` : `Added ${name.trim()}.`);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save product.");
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
      <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-surface border border-border rounded-lg p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold text-ink">
            {product ? "Edit product" : "Add product"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-10 h-10 rounded-md hover:bg-surface-muted flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {error && (
          <div className="mb-3 rounded-md border border-danger bg-danger-soft px-3 py-2 text-sm text-danger">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-sm font-medium text-ink mb-1">Product name</label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Four Cousins Sweet Red"
                className="w-full h-12 px-3 rounded-md border border-border bg-surface text-ink text-sm"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-ink mb-1">Category</label>
              <input
                type="text"
                list="dny-categories-list"
                required
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="Pick or type e.g. Beer, Red Wine"
                className="w-full h-12 px-3 rounded-md border border-border bg-surface text-ink text-sm"
              />
              <datalist id="dny-categories-list">
                {existingCategories.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="block text-sm font-medium text-ink mb-1">Size</label>
              <input
                type="text"
                value={size}
                onChange={(e) => setSize(e.target.value)}
                placeholder="e.g. 750ml, 600ml, 1L"
                className="w-full h-12 px-3 rounded-md border border-border bg-surface text-ink text-sm"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-sm font-medium text-ink mb-1">
                Barcode (leave blank for non-barcoded items like ice bags)
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={barcode}
                  onChange={(e) => setBarcode(e.target.value)}
                  placeholder="Scan or type barcode"
                  className="flex-1 h-12 px-3 rounded-md border border-border bg-surface text-ink text-sm font-mono"
                />
                <button
                  type="button"
                  onClick={() => setCameraOpen(true)}
                  title="Scan barcode with camera"
                  className="h-12 px-4 rounded-md border border-border bg-surface hover:bg-wine-soft hover:text-wine hover:border-wine text-sm font-medium inline-flex items-center gap-2 shrink-0 cursor-pointer"
                >
                  <Camera className="w-4 h-4" />
                  Scan
                </button>
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-ink mb-1">Sell price (₦)</label>
              <input
                type="text"
                inputMode="decimal"
                required
                value={sellNaira}
                onChange={(e) => setSellNaira(e.target.value)}
                placeholder="9500"
                className="w-full h-12 px-3 rounded-md border border-border bg-surface text-ink text-sm tabular-nums"
              />
            </div>

            {isOwner && (
              <div>
                <label className="block text-sm font-medium text-ink mb-1">
                  Cost price (₦, owner only)
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={costNaira}
                  onChange={(e) => setCostNaira(e.target.value)}
                  placeholder="7600"
                  className="w-full h-12 px-3 rounded-md border border-border bg-surface text-ink text-sm tabular-nums"
                />
              </div>
            )}

            <div>
              <label className="block text-sm font-medium text-ink mb-1">
                Bottles in stock right now
              </label>
              <input
                type="number"
                step="1"
                required
                value={stock}
                onChange={(e) => setStock(e.target.value)}
                className="w-full h-12 px-3 rounded-md border border-border bg-surface text-ink text-sm tabular-nums"
              />
              <p className="mt-1 text-xs text-ink-muted">
                Count single bottles (e.g. 20 cartons × 12 = 240).
              </p>
            </div>

            <div>
              <label className="block text-sm font-medium text-ink mb-1">Low stock warning at</label>
              <input
                type="number"
                step="1"
                min="0"
                required
                value={lowStockAt}
                onChange={(e) => setLowStockAt(e.target.value)}
                className="w-full h-12 px-3 rounded-md border border-border bg-surface text-ink text-sm tabular-nums"
              />
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-sm text-ink cursor-pointer">
            <input
              type="checkbox"
              checked={active}
              onChange={(e) => setActive(e.target.checked)}
              className="w-4 h-4 accent-wine"
            />
            Product is active (visible on till)
          </label>

          {/* Packs */}
          <div className="pt-4 border-t border-border space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-ink">
                  Sell as a carton or crate too? (optional)
                </h3>
                <p className="text-xs text-ink-muted mt-0.5">
                  Skip this if you only sell single bottles. Use it if customers also buy a full carton, crate, or pack at a special price.
                </p>
              </div>
              <button
                type="button"
                onClick={addPack}
                className="h-10 px-3 rounded-md border border-border bg-surface hover:bg-surface-muted text-xs font-medium inline-flex items-center gap-1 shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add carton / pack
              </button>
            </div>

            {packs.length > 0 && (
              <div className="space-y-3">
                {packs.map((pk, idx) => {
                  const unitsNum = Math.max(1, Number.parseInt(pk.units || "0", 10) || 0);
                  let previewPrice = "";
                  let perBottle = "";
                  try {
                    if (pk.priceNaira.trim()) {
                      const k = nairaToKobo(pk.priceNaira);
                      previewPrice = formatNaira(k);
                      if (unitsNum > 0) {
                        perBottle = formatNaira(Math.round(k / unitsNum));
                      }
                    }
                  } catch {
                    // ignore partial input
                  }

                  return (
                    <div
                      key={idx}
                      className="rounded-lg bg-canvas p-3.5 border border-border space-y-3"
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-medium text-ink mb-1">
                            What do you call it?
                          </label>
                          <input
                            type="text"
                            placeholder="e.g. Carton, Crate, Case"
                            value={pk.name}
                            onChange={(e) => updatePack(idx, { name: e.target.value })}
                            className="w-full h-11 px-3 rounded-md border border-border bg-surface text-sm"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-medium text-ink mb-1">
                            How many bottles inside?
                          </label>
                          <input
                            type="number"
                            min="1"
                            step="1"
                            placeholder="e.g. 12"
                            value={pk.units}
                            onChange={(e) => updatePack(idx, { units: e.target.value })}
                            className="w-full h-11 px-3 rounded-md border border-border bg-surface text-sm tabular-nums"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-medium text-ink mb-1">
                            Price for the whole pack (₦)
                          </label>
                          <input
                            type="text"
                            inputMode="decimal"
                            placeholder="e.g. 5400"
                            value={pk.priceNaira}
                            onChange={(e) => updatePack(idx, { priceNaira: e.target.value })}
                            className="w-full h-11 px-3 rounded-md border border-border bg-surface text-sm tabular-nums"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-medium text-ink mb-1">
                            Pack barcode (optional — leave blank if none)
                          </label>
                          <input
                            type="text"
                            placeholder="Only if the carton has its own barcode"
                            value={pk.barcode}
                            onChange={(e) => updatePack(idx, { barcode: e.target.value })}
                            className="w-full h-11 px-3 rounded-md border border-border bg-surface text-sm font-mono"
                          />
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-border/70">
                        <p className="text-xs text-ink-muted">
                          {pk.name.trim() && unitsNum > 0 && previewPrice ? (
                            <>
                              1 <strong className="text-ink">{pk.name.trim()}</strong> ={" "}
                              <strong className="text-ink">{unitsNum} bottles</strong> sold
                              together for <strong className="text-ink">{previewPrice}</strong>
                              {perBottle ? ` (${perBottle} each)` : ""}.
                            </>
                          ) : (
                            "Fill in the name, bottles inside, and pack price."
                          )}
                        </p>
                        <button
                          type="button"
                          onClick={() => removePack(idx)}
                          className="h-9 px-2.5 rounded-md text-xs font-medium text-danger hover:bg-danger-soft inline-flex items-center gap-1 shrink-0 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Remove
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-border">
            <button
              type="button"
              onClick={onClose}
              className="h-12 px-4 rounded-md border border-border hover:bg-surface-muted text-sm font-medium cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="h-12 px-5 rounded-md bg-wine hover:bg-wine-hover text-white text-sm font-medium cursor-pointer"
            >
              {product ? "Save changes" : "Add product"}
            </button>
          </div>
        </form>
      </div>

      {cameraOpen && (
        <CameraScannerModal
          title="Scan product barcode"
          onDetected={(code) => {
            setBarcode(code);
            setCameraOpen(false);
          }}
          onClose={() => setCameraOpen(false)}
        />
      )}
    </div>
  );
}

function CsvImportModal({
  ownerUid,
  onClose,
  onImported,
  onSyncError,
}: {
  ownerUid: string;
  onClose: () => void;
  onImported: (msg: string) => void;
  onSyncError: (err: Error) => void;
}) {
  const [rows, setRows] = useState<ParsedCsvRow[]>([]);

  const validProducts = rows.flatMap((r) => (r.product ? [r.product] : []));
  const errorRows = rows.filter((r) => r.error);

  async function handleFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setRows(parseProductsCsv(text));
  }

  function handleImport() {
    if (validProducts.length === 0) return;
    batchImportProducts(validProducts, ownerUid, onSyncError);
    onImported(`Imported ${validProducts.length} products.`);
    onClose();
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
      <div className="w-full max-w-xl max-h-[85vh] overflow-y-auto bg-surface border border-border rounded-lg p-6">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-lg font-semibold text-ink">Import products from CSV</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-10 h-10 rounded-md hover:bg-surface-muted flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <p className="text-xs text-ink-muted mb-3">
          Header columns: <span className="font-mono">name, category, size, barcode, sellPrice, costPrice, stock, lowStockAt</span>. Prices are in Naira (converted to integer kobo on import).
        </p>

        <input
          type="file"
          accept=".csv,text/csv"
          onChange={(e) => void handleFile(e)}
          className="w-full h-12 px-3 py-2.5 rounded-md border border-border bg-canvas text-sm mb-4"
        />

        {rows.length > 0 && (
          <div className="space-y-3 mb-4">
            <div className="text-sm">
              <span className="text-ok font-medium">{validProducts.length} valid</span>
              {errorRows.length > 0 && (
                <span className="ml-3 text-danger font-medium">{errorRows.length} errors</span>
              )}
            </div>

            {errorRows.length > 0 && (
              <div className="max-h-36 overflow-y-auto rounded-md border border-danger bg-danger-soft p-3 text-xs text-danger space-y-1">
                {errorRows.map((r) => (
                  <div key={r.rowNumber}>
                    Row {r.rowNumber}: {r.error}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="h-12 px-4 rounded-md border border-border hover:bg-surface-muted text-sm font-medium cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={validProducts.length === 0}
            onClick={handleImport}
            className="h-12 px-5 rounded-md bg-wine hover:bg-wine-hover disabled:opacity-50 text-white text-sm font-medium cursor-pointer"
          >
            Import {validProducts.length} products
          </button>
        </div>
      </div>
    </div>
  );
}
