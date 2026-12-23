import { useEffect, useId, useRef, useState } from "react";
import { Camera, X } from "lucide-react";
import { Html5Qrcode, Html5QrcodeSupportedFormats } from "html5-qrcode";

interface CameraScannerModalProps {
  title?: string;
  onDetected: (barcode: string) => void;
  onClose: () => void;
}

const SUPPORTED_FORMATS = [
  Html5QrcodeSupportedFormats.EAN_13,
  Html5QrcodeSupportedFormats.EAN_8,
  Html5QrcodeSupportedFormats.UPC_A,
  Html5QrcodeSupportedFormats.UPC_E,
  Html5QrcodeSupportedFormats.CODE_128,
  Html5QrcodeSupportedFormats.CODE_39,
  Html5QrcodeSupportedFormats.QR_CODE,
];

export function CameraScannerModal({
  title = "Scan barcode with camera",
  onDetected,
  onClose,
}: CameraScannerModalProps) {
  const reactId = useId().replace(/:/g, "");
  const containerId = `dny-cam-scanner-${reactId}`;
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const detectedRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(true);

  useEffect(() => {
    let active = true;
    const scanner = new Html5Qrcode(containerId, {
      formatsToSupport: SUPPORTED_FORMATS,
      verbose: false,
    });
    scannerRef.current = scanner;

    async function start() {
      try {
        await scanner.start(
          { facingMode: "environment" },
          { fps: 12, qrbox: { width: 280, height: 150 } },
          (decodedText) => {
            if (!active || detectedRef.current) return;
            detectedRef.current = true;
            const code = decodedText.trim();
            void scanner
              .stop()
              .catch(() => undefined)
              .finally(() => {
                onDetected(code);
              });
          },
          () => {
            // Ignore per-frame decode misses
          }
        );
        if (active) setStarting(false);
      } catch (err) {
        if (!active) return;
        setStarting(false);
        const message = err instanceof Error ? err.message : String(err);
        if (/permission|denied|notallowed/i.test(message)) {
          setError(
            "Camera permission denied. Allow camera access in your browser/macOS settings and try again."
          );
        } else if (/notfound|no camera/i.test(message)) {
          setError("No camera found on this device.");
        } else {
          setError(`Could not start camera: ${message}`);
        }
      }
    }

    void start();

    return () => {
      active = false;
      const current = scannerRef.current;
      scannerRef.current = null;
      if (current) {
        if (current.isScanning) {
          void current.stop().then(() => current.clear()).catch(() => undefined);
        } else {
          try {
            current.clear();
          } catch {
            // Already cleared
          }
        }
      }
    };
  }, [containerId, onDetected]);

  return (
    <div className="fixed inset-0 z-[60] bg-black/50 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-surface border border-border rounded-lg p-5">
        <div className="flex items-center justify-between gap-3 mb-3">
          <div className="flex items-center gap-2">
            <Camera className="w-5 h-5 text-wine" />
            <h2 className="text-base font-semibold text-ink">{title}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close camera scanner"
            className="w-10 h-10 rounded-md hover:bg-surface-muted flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="relative rounded-md overflow-hidden border border-border bg-black min-h-[260px] flex items-center justify-center">
          <div id={containerId} className="w-full" />
          {starting && !error && (
            <div className="absolute inset-0 flex items-center justify-center bg-black/70 text-white text-sm">
              Starting camera...
            </div>
          )}
        </div>

        {error ? (
          <div className="mt-3 rounded-md border border-danger bg-danger-soft px-3 py-2 text-sm text-danger">
            {error}
          </div>
        ) : (
          <p className="mt-3 text-xs text-ink-muted text-center">
            Hold the barcode flat and well-lit inside the frame. It scans automatically.
          </p>
        )}

        <div className="mt-4 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="h-12 px-4 rounded-md border border-border hover:bg-surface-muted text-sm font-medium cursor-pointer"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
