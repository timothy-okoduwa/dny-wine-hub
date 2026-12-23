import { useState } from "react";
import { Delete, Lock, LogOut, WifiOff } from "lucide-react";
import { useAuth } from "../context/AuthContext.js";
import { useOnlineStatus } from "../lib/useOnlineStatus.js";

const DIGITS = ["1", "2", "3", "4", "5", "6", "7", "8", "9"];

export function PinLockScreen() {
  const { profile, unlockWithPin, setPin, hasPin, logOut } = useAuth();
  const online = useOnlineStatus();
  const [pin, setPinInput] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [step, setStep] = useState<"enter" | "create" | "confirm">(hasPin ? "enter" : "create");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const activeValue = step === "confirm" ? confirmPin : pin;

  function pushDigit(d: string) {
    setError(null);
    if (activeValue.length >= 4) return;
    if (step === "confirm") {
      setConfirmPin((prev) => prev + d);
    } else {
      setPinInput((prev) => prev + d);
    }
  }

  function backspace() {
    setError(null);
    if (step === "confirm") {
      setConfirmPin((prev) => prev.slice(0, -1));
    } else {
      setPinInput((prev) => prev.slice(0, -1));
    }
  }

  async function submit() {
    if (activeValue.length !== 4) {
      setError("Enter a 4-digit PIN.");
      return;
    }

    if (step === "enter") {
      setBusy(true);
      const ok = await unlockWithPin(pin);
      setBusy(false);
      if (!ok) {
        setError("Incorrect PIN. Try again.");
        setPinInput("");
      }
      return;
    }

    if (step === "create") {
      setStep("confirm");
      return;
    }

    if (confirmPin !== pin) {
      setError("PINs do not match. Start again.");
      setPinInput("");
      setConfirmPin("");
      setStep("create");
      return;
    }

    setBusy(true);
    await setPin(pin);
    const unlocked = await unlockWithPin(pin);
    setBusy(false);
    if (!unlocked) {
      setError("Could not save PIN.");
    }
  }

  const title =
    step === "enter"
      ? "Enter PIN to unlock"
      : step === "create"
        ? "Create a 4-digit PIN"
        : "Confirm your 4-digit PIN";

  return (
    <div className="min-h-full bg-canvas flex items-center justify-center p-6">
      <div className="w-full max-w-sm bg-surface border border-border rounded-lg p-7">
        <div className="flex flex-col items-center text-center mb-5">
          <div className="w-12 h-12 rounded-full bg-wine-soft text-wine flex items-center justify-center mb-3">
            <Lock className="w-5 h-5" />
          </div>
          <h1 className="text-lg font-semibold text-ink">{title}</h1>
          <p className="text-sm text-ink-muted mt-0.5">
            Signed in as <span className="font-medium text-ink">{profile?.name}</span>
          </p>
        </div>

        <div className="flex justify-center gap-3 mb-4" aria-label="PIN dots">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className={`w-4 h-4 rounded-full border ${
                i < activeValue.length
                  ? "bg-wine border-wine"
                  : "bg-surface border-border-strong"
              }`}
            />
          ))}
        </div>

        {error && (
          <div className="mb-4 rounded-md border border-danger bg-danger-soft px-3 py-2 text-sm text-danger text-center">
            {error}
          </div>
        )}

        <div className="grid grid-cols-3 gap-2.5 mb-4">
          {DIGITS.map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => pushDigit(d)}
              className="h-14 rounded-md border border-border bg-surface hover:bg-surface-muted text-xl font-medium text-ink tabular-nums cursor-pointer"
            >
              {d}
            </button>
          ))}
          <button
            type="button"
            onClick={backspace}
            aria-label="Backspace"
            className="h-14 rounded-md border border-border bg-surface-muted hover:bg-border text-ink flex items-center justify-center cursor-pointer"
          >
            <Delete className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={() => pushDigit("0")}
            className="h-14 rounded-md border border-border bg-surface hover:bg-surface-muted text-xl font-medium text-ink tabular-nums cursor-pointer"
          >
            0
          </button>
          <button
            type="button"
            disabled={busy || activeValue.length !== 4}
            onClick={submit}
            className="h-14 rounded-md bg-wine hover:bg-wine-hover disabled:opacity-50 text-white font-medium text-base cursor-pointer"
          >
            {step === "create" ? "Next" : "OK"}
          </button>
        </div>

        <div className="pt-4 border-t border-border">
          <button
            type="button"
            disabled={!online}
            onClick={() => void logOut()}
            className="w-full h-12 rounded-md border border-border bg-surface hover:bg-surface-muted disabled:opacity-50 text-sm font-medium text-ink flex items-center justify-center gap-2 cursor-pointer"
          >
            {online ? <LogOut className="w-4 h-4" /> : <WifiOff className="w-4 h-4" />}
            Switch user
          </button>
          <p className="mt-2 text-xs text-ink-muted text-center">
            Switching to a different user requires an internet connection.
          </p>
        </div>
      </div>
    </div>
  );
}
