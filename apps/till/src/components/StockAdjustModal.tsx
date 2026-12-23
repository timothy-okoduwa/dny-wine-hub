import { useState, type FormEvent } from "react";
import { X } from "lucide-react";
import type { ProductDoc, StockMovementReason } from "@dny/shared";
import { adjustProductStock } from "../lib/products.js";

interface StockAdjustModalProps {
  product: ProductDoc;
  ownerUid: string;
  isOwner: boolean;
  onClose: () => void;
  onSyncError: (err: Error) => void;
  onSaved: (message: string) => void;
}

export function StockAdjustModal({
  product,
  ownerUid,
  isOwner,
  onClose,
  onSyncError,
  onSaved,
}: StockAdjustModalProps) {
  const [reason, setReason] = useState<
    Extract<StockMovementReason, "restock" | "breakage" | "correction">
  >("restock");
  const [quantity, setQuantity] = useState("");
  const [unitsPerPack, setUnitsPerPack] = useState("1");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);

  const qtyNum = Number.parseInt(quantity || "0", 10);
  const perPackNum = Math.max(1, Number.parseInt(unitsPerPack || "1", 10) || 1);
  const totalUnitsPreview = Number.isFinite(qtyNum) ? qtyNum * perPackNum : 0;

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!Number.isFinite(qtyNum) || qtyNum === 0) {
      setError("Enter a non-zero whole number.");
      return;
    }

    const totalUnits = qtyNum * perPackNum;
    let change = totalUnits;
    if (reason === "restock") {
      change = Math.abs(totalUnits);
    } else if (reason === "breakage") {
      change = -Math.abs(totalUnits);
    }

    adjustProductStock({
      productId: product.id,
      productName: product.name,
      change,
      reason,
      byUid: ownerUid,
      note,
      onSyncError,
    });

    const label =
      reason === "restock"
        ? `Restocked +${change}`
        : reason === "breakage"
          ? `Recorded breakage ${change}`
          : `Corrected stock (${change > 0 ? `+${change}` : change})`;
    onSaved(`${label} units for ${product.name}.`);
    onClose();
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-surface border border-border rounded-lg p-6">
        <div className="flex items-start justify-between gap-4 mb-4">
          <div>
            <h2 className="text-lg font-semibold text-ink">Adjust stock</h2>
            <p className="text-sm text-ink-muted">
              {product.name} · Current: <span className="font-semibold tabular-nums">{product.stock}</span> units
            </p>
          </div>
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
          {isOwner && (
            <div className="grid grid-cols-3 gap-2">
              {(["restock", "breakage", "correction"] as const).map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setReason(opt)}
                  className={`h-12 rounded-md border text-sm font-medium capitalize cursor-pointer ${
                    reason === opt
                      ? opt === "breakage"
                        ? "bg-danger text-white border-danger"
                        : "bg-wine text-white border-wine"
                      : "bg-surface text-ink border-border hover:bg-surface-muted"
                  }`}
                >
                  {opt}
                </button>
              ))}
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="adj-qty" className="block text-sm font-medium text-ink mb-1">
                Quantity (packs or units)
              </label>
              <input
                id="adj-qty"
                type="number"
                step="1"
                required
                autoFocus
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                placeholder={reason === "correction" ? "e.g. -2 or 5" : "e.g. 20"}
                className="w-full h-12 px-3 rounded-md border border-border bg-surface text-ink tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="adj-per-pack" className="block text-sm font-medium text-ink mb-1">
                Units per carton/pack
              </label>
              <input
                id="adj-per-pack"
                type="number"
                min="1"
                step="1"
                value={unitsPerPack}
                onChange={(e) => setUnitsPerPack(e.target.value)}
                className="w-full h-12 px-3 rounded-md border border-border bg-surface text-ink tabular-nums"
              />
            </div>
          </div>

          <div className="space-y-1">
            {product.packs.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pb-1">
                <button
                  type="button"
                  onClick={() => setUnitsPerPack("1")}
                  className={`h-8 px-2.5 rounded border text-xs cursor-pointer ${
                    perPackNum === 1
                      ? "bg-wine-soft border-wine text-wine font-medium"
                      : "bg-surface border-border text-ink"
                  }`}
                >
                  Single (1)
                </button>
                {product.packs.map((pk) => (
                  <button
                    key={pk.name}
                    type="button"
                    onClick={() => setUnitsPerPack(String(pk.units))}
                    className={`h-8 px-2.5 rounded border text-xs cursor-pointer ${
                      perPackNum === pk.units
                        ? "bg-wine-soft border-wine text-wine font-medium"
                        : "bg-surface border-border text-ink"
                    }`}
                  >
                    {pk.name} ({pk.units})
                  </button>
                ))}
              </div>
            )}
            <p className="text-xs text-ink-muted">
              {totalUnitsPreview !== 0
                ? `Total change: ${reason === "breakage" ? -Math.abs(totalUnitsPreview) : reason === "restock" ? `+${Math.abs(totalUnitsPreview)}` : totalUnitsPreview} single units (${Math.abs(qtyNum)} × ${perPackNum}).`
                : "Example: 20 cartons × 12 bottles = +240 single units."}
            </p>
          </div>

          <div>
            <label htmlFor="adj-note" className="block text-sm font-medium text-ink mb-1">
              Note (optional)
            </label>
            <input
              id="adj-note"
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={
                reason === "restock"
                  ? "Supplier invoice / delivery note"
                  : reason === "breakage"
                    ? "Dropped bottle on shelf"
                    : "Physical stock count variance"
              }
              className="w-full h-12 px-3 rounded-md border border-border bg-surface text-ink text-sm"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="h-12 px-4 rounded-md border border-border bg-surface hover:bg-surface-muted text-sm font-medium cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="h-12 px-5 rounded-md bg-wine hover:bg-wine-hover text-white text-sm font-medium cursor-pointer"
            >
              Save adjustment
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
