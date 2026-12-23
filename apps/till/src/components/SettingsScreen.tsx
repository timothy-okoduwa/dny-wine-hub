import { useEffect, useState, type FormEvent } from "react";
import { Lock, Printer, RefreshCw, Store } from "lucide-react";
import type { PaperWidth } from "@dny/shared";
import { useAuth } from "../context/AuthContext.js";
import type { PrinterSummary } from "../../electron/preload.js";
import { saveShopSettings, type ShopSettings } from "../lib/settings.js";
import {
  buildReceiptHtml,
  buildTestReceiptData,
  printReceiptHtml,
} from "../lib/receiptHtml.js";

interface SettingsScreenProps {
  settings: ShopSettings;
  isOwner: boolean;
  ownerUid: string;
  tillId: string;
  staffName: string;
  selectedPrinter: string;
  paperWidth: PaperWidth;
  autoPrint: boolean;
  onSavePrinterPrefs: (prefs: {
    selectedPrinter: string;
    paperWidth: PaperWidth;
    autoPrint: boolean;
  }) => Promise<void>;
  onNotice: (msg: string) => void;
  onError: (msg: string) => void;
}

export function SettingsScreen({
  settings,
  isOwner,
  ownerUid,
  tillId,
  staffName,
  selectedPrinter,
  paperWidth,
  autoPrint,
  onSavePrinterPrefs,
  onNotice,
  onError,
}: SettingsScreenProps) {
  const { hasPin, setPin } = useAuth();
  const [pinDraft, setPinDraft] = useState("");
  const [pinConfirm, setPinConfirm] = useState("");
  const [pinError, setPinError] = useState<string | null>(null);
  const [savingPin, setSavingPin] = useState(false);

  const [printers, setPrinters] = useState<PrinterSummary[]>([]);
  const [loadingPrinters, setLoadingPrinters] = useState(false);
  const [printerDraft, setPrinterDraft] = useState(selectedPrinter);
  const [widthDraft, setWidthDraft] = useState<PaperWidth>(paperWidth);
  const [autoPrintDraft, setAutoPrintDraft] = useState(autoPrint);
  const [autoStart, setAutoStart] = useState(false);
  const [testingPrint, setTestingPrint] = useState(false);

  const [shopName, setShopName] = useState(settings.shopName);
  const [address, setAddress] = useState(settings.address);
  const [phone, setPhone] = useState(settings.phone);
  const [receiptFooter, setReceiptFooter] = useState(settings.receiptFooter);
  const [logoUrl, setLogoUrl] = useState(settings.logoUrl ?? "");
  const [savingShop, setSavingShop] = useState(false);

  useEffect(() => {
    setShopName(settings.shopName);
    setAddress(settings.address);
    setPhone(settings.phone);
    setReceiptFooter(settings.receiptFooter);
    setLogoUrl(settings.logoUrl ?? "");
  }, [settings]);

  useEffect(() => {
    setPrinterDraft(selectedPrinter);
    setWidthDraft(paperWidth);
    setAutoPrintDraft(autoPrint);
  }, [selectedPrinter, paperWidth, autoPrint]);

  async function refreshPrinters() {
    if (!window.tillApi) {
      setPrinters([]);
      return;
    }
    setLoadingPrinters(true);
    try {
      const list = await window.tillApi.listPrinters();
      setPrinters(list);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Could not list printers.");
    } finally {
      setLoadingPrinters(false);
    }
  }

  useEffect(() => {
    void refreshPrinters();
    if (window.tillApi) {
      void window.tillApi.getAutoStart().then(setAutoStart).catch(() => undefined);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleSavePrinter(e: FormEvent) {
    e.preventDefault();
    await onSavePrinterPrefs({
      selectedPrinter: printerDraft,
      paperWidth: widthDraft,
      autoPrint: autoPrintDraft,
    });
    onNotice(`Saved printer settings (${widthDraft}).`);
  }

  async function handleTestPrint() {
    setTestingPrint(true);
    const html = buildReceiptHtml(
      buildTestReceiptData(tillId, staffName),
      settings,
      widthDraft
    );
    const res = await printReceiptHtml(html, printerDraft || undefined);
    setTestingPrint(false);
    if (res.ok) {
      onNotice("Test receipt sent to printer.");
    } else {
      onError(`Test print failed: ${res.error ?? "Unknown error"}`);
    }
  }

  async function handleSaveShop(e: FormEvent) {
    e.preventDefault();
    setSavingShop(true);
    try {
      await saveShopSettings(
        {
          shopName,
          address,
          phone,
          receiptFooter,
          paperWidth: widthDraft,
          logoUrl: logoUrl.trim() || undefined,
        },
        ownerUid
      );
      onNotice("Saved shop settings.");
    } catch (err) {
      onError(err instanceof Error ? err.message : "Could not save shop settings.");
    } finally {
      setSavingShop(false);
    }
  }

  async function handleSavePin(e: FormEvent) {
    e.preventDefault();
    setPinError(null);
    if (!/^\d{4}$/.test(pinDraft)) {
      setPinError("PIN must be exactly 4 digits (0–9).");
      return;
    }
    if (pinDraft !== pinConfirm) {
      setPinError("PINs do not match.");
      return;
    }
    setSavingPin(true);
    try {
      await setPin(pinDraft);
      setPinDraft("");
      setPinConfirm("");
      onNotice("4-digit lock PIN saved.");
    } catch (err) {
      setPinError(err instanceof Error ? err.message : "Could not save PIN.");
    } finally {
      setSavingPin(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-ink">Printer & Settings</h1>
        <p className="text-sm text-ink-muted">
          Configure this till&apos;s thermal printer (80mm or 58mm) and shop receipt details.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Screen lock PIN */}
        <section className="bg-surface border border-border rounded-lg p-5">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <Lock className="w-5 h-5 text-wine" />
              <h2 className="text-base font-semibold text-ink">Screen lock PIN</h2>
            </div>
            <span
              className={`px-2.5 py-0.5 rounded text-xs font-medium ${
                hasPin ? "bg-ok-soft text-ok" : "bg-warn-soft text-warn"
              }`}
            >
              {hasPin ? "PIN set" : "Not set yet"}
            </span>
          </div>
          <p className="text-xs text-ink-muted mb-4">
            Used when you click <strong>Lock</strong> at the top right so nobody else uses the till while you step away. Works offline.
          </p>

          {pinError && (
            <div className="mb-3 rounded-md border border-danger bg-danger-soft px-3 py-2 text-sm text-danger">
              {pinError}
            </div>
          )}

          <form onSubmit={(e) => void handleSavePin(e)} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-medium text-ink mb-1">
                  {hasPin ? "New 4-digit PIN" : "4-digit PIN"}
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  pattern="\d{4}"
                  required
                  value={pinDraft}
                  onChange={(e) => setPinDraft(e.target.value.replace(/\D/g, "").slice(0, 4))}
                  placeholder="••••"
                  className="w-full h-12 px-3 rounded-md border border-border bg-surface text-lg tracking-widest text-center tabular-nums"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-ink mb-1">
                  Confirm PIN
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  pattern="\d{4}"
                  required
                  value={pinConfirm}
                  onChange={(e) => setPinConfirm(e.target.value.replace(/\D/g, "").slice(0, 4))}
                  placeholder="••••"
                  className="w-full h-12 px-3 rounded-md border border-border bg-surface text-lg tracking-widest text-center tabular-nums"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={savingPin || pinDraft.length !== 4 || pinConfirm.length !== 4}
              className="w-full h-12 rounded-md bg-wine hover:bg-wine-hover disabled:opacity-50 text-white text-sm font-medium cursor-pointer"
            >
              {savingPin ? "Saving..." : hasPin ? "Update PIN" : "Save 4-digit PIN"}
            </button>
          </form>
        </section>

        {/* Local printer settings */}
        <section className="bg-surface border border-border rounded-lg p-5">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <Printer className="w-5 h-5 text-wine" />
              <h2 className="text-base font-semibold text-ink">Receipt printer (this till)</h2>
            </div>
            <button
              type="button"
              onClick={() => void refreshPrinters()}
              className="h-10 px-3 rounded-md border border-border bg-surface hover:bg-surface-muted text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingPrinters ? "animate-spin" : ""}`} />
              Refresh
            </button>
          </div>

          <form onSubmit={(e) => void handleSavePrinter(e)} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-ink mb-1">
                Installed printer
              </label>
              {window.tillApi ? (
                <select
                  value={printerDraft}
                  onChange={(e) => setPrinterDraft(e.target.value)}
                  className="w-full h-12 px-3 rounded-md border border-border bg-surface text-sm text-ink"
                >
                  <option value="">System default printer</option>
                  {printers.map((p) => (
                    <option key={p.name} value={p.name}>
                      {p.displayName} {p.isDefault ? "(default)" : ""}
                    </option>
                  ))}
                </select>
              ) : (
                <div className="rounded-md border border-border bg-canvas px-3 py-2.5 text-xs text-ink-muted">
                  Running in browser preview. Installed Windows/macOS printer list and silent printing are available in the Electron desktop app. Test print opens the browser print dialog.
                </div>
              )}
            </div>

            <div>
              <label className="block text-sm font-medium text-ink mb-1">
                Paper width
              </label>
              <div className="grid grid-cols-2 gap-2">
                {(["80mm", "58mm"] as const).map((w) => (
                  <button
                    key={w}
                    type="button"
                    onClick={() => setWidthDraft(w)}
                    className={`h-12 rounded-md border text-sm font-medium cursor-pointer ${
                      widthDraft === w
                        ? "bg-wine text-white border-wine"
                        : "bg-surface text-ink border-border hover:bg-surface-muted"
                    }`}
                  >
                    {w} thermal
                  </button>
                ))}
              </div>
            </div>

            <label className="inline-flex items-center gap-2 text-sm text-ink cursor-pointer">
              <input
                type="checkbox"
                checked={autoPrintDraft}
                onChange={(e) => setAutoPrintDraft(e.target.checked)}
                className="w-4 h-4 accent-wine"
              />
              Print receipt automatically after every sale
            </label>

            {window.tillApi && (
              <label className="flex items-center gap-2 text-sm text-ink cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoStart}
                  onChange={async (e) => {
                    const next = e.target.checked;
                    const saved = await window.tillApi!.setAutoStart(next);
                    setAutoStart(saved);
                    onNotice(
                      saved
                        ? "Till will now open automatically when Windows starts."
                        : "Auto-start turned off."
                    );
                  }}
                  className="w-4 h-4 accent-wine"
                />
                Open till automatically when computer turns on
              </label>
            )}

            <div className="flex flex-wrap gap-2 pt-2">
              <button
                type="submit"
                className="flex-1 h-12 px-4 rounded-md bg-wine hover:bg-wine-hover text-white text-sm font-medium cursor-pointer"
              >
                Save printer settings
              </button>
              <button
                type="button"
                disabled={testingPrint}
                onClick={() => void handleTestPrint()}
                className="h-12 px-4 rounded-md border border-border bg-surface hover:bg-surface-muted disabled:opacity-50 text-sm font-medium inline-flex items-center gap-2 cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                {testingPrint ? "Printing..." : "Test print"}
              </button>
            </div>
          </form>
        </section>

        {/* Shop receipt details (owner only) */}
        {isOwner && (
          <section className="bg-surface border border-border rounded-lg p-5">
            <div className="flex items-center gap-2 mb-4">
              <Store className="w-5 h-5 text-wine" />
              <h2 className="text-base font-semibold text-ink">Shop details on receipt</h2>
            </div>

            <form onSubmit={(e) => void handleSaveShop(e)} className="space-y-3">
              <div>
                <label className="block text-sm font-medium text-ink mb-1">Shop name</label>
                <input
                  type="text"
                  required
                  value={shopName}
                  onChange={(e) => setShopName(e.target.value)}
                  className="w-full h-12 px-3 rounded-md border border-border bg-surface text-sm text-ink"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-ink mb-1">Address</label>
                <input
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="w-full h-12 px-3 rounded-md border border-border bg-surface text-sm text-ink"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-ink mb-1">Phone number</label>
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full h-12 px-3 rounded-md border border-border bg-surface text-sm text-ink"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-ink mb-1">Receipt footer</label>
                <input
                  type="text"
                  value={receiptFooter}
                  onChange={(e) => setReceiptFooter(e.target.value)}
                  className="w-full h-12 px-3 rounded-md border border-border bg-surface text-sm text-ink"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-ink mb-1">
                  Logo URL (optional)
                </label>
                <input
                  type="url"
                  value={logoUrl}
                  onChange={(e) => setLogoUrl(e.target.value)}
                  placeholder="https://..."
                  className="w-full h-12 px-3 rounded-md border border-border bg-surface text-sm text-ink"
                />
              </div>

              <button
                type="submit"
                disabled={savingShop}
                className="w-full h-12 rounded-md bg-wine hover:bg-wine-hover disabled:opacity-50 text-white text-sm font-medium cursor-pointer"
              >
                {savingShop ? "Saving..." : "Save shop details"}
              </button>
            </form>
          </section>
        )}
      </div>
    </div>
  );
}
