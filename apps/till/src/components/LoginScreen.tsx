import { useState, type FormEvent } from "react";
import { Wine, WifiOff } from "lucide-react";
import { useAuth } from "../context/AuthContext.js";
import { useOnlineStatus } from "../lib/useOnlineStatus.js";

export function LoginScreen() {
  const { signIn, authError, clearAuthError, tillId } = useAuth();
  const online = useOnlineStatus();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const errorMessage = localError ?? authError;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setLocalError(null);
    clearAuthError();

    if (!online) {
      setLocalError("Internet is required to sign in as a user.");
      return;
    }

    setSubmitting(true);
    try {
      await signIn(email, password);
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code ?? "";
      if (code === "auth/invalid-credential" || code === "auth/wrong-password" || code === "auth/user-not-found") {
        setLocalError("Incorrect email or password.");
      } else if (code === "auth/network-request-failed") {
        setLocalError("No internet connection. Check the network and try again.");
      } else if (code === "auth/too-many-requests") {
        setLocalError("Too many failed attempts. Please wait a minute and try again.");
      } else {
        setLocalError(err instanceof Error ? err.message : "Sign-in failed.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-full bg-canvas flex items-center justify-center p-6">
      <div className="w-full max-w-md bg-surface border border-border rounded-lg p-8">
        <div className="flex items-center gap-3 mb-6">
          <div className="w-12 h-12 rounded-lg bg-wine text-white flex items-center justify-center shrink-0">
            <Wine className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-semibold text-ink">DNY Wine Hub</h1>
            <p className="text-sm text-ink-muted">Till {tillId} · Staff sign in</p>
          </div>
        </div>

        {!online && (
          <div className="mb-4 flex items-start gap-2 rounded-md border border-warn bg-warn-soft px-3 py-2.5 text-sm text-warn">
            <WifiOff className="w-4 h-4 mt-0.5 shrink-0" />
            <span>You are offline. Signing in as a user requires internet.</span>
          </div>
        )}

        {errorMessage && (
          <div className="mb-4 rounded-md border border-danger bg-danger-soft px-3 py-2.5 text-sm text-danger">
            {errorMessage}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="email" className="block text-sm font-medium text-ink mb-1.5">
              Email address
            </label>
            <input
              id="email"
              type="email"
              autoComplete="username"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@dnywinehub.com"
              className="w-full h-12 px-3 rounded-md border border-border bg-surface text-ink text-base"
            />
          </div>

          <div>
            <label htmlFor="password" className="block text-sm font-medium text-ink mb-1.5">
              Password
            </label>
            <input
              id="password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter password"
              className="w-full h-12 px-3 rounded-md border border-border bg-surface text-ink text-base"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full h-12 rounded-md bg-wine hover:bg-wine-hover disabled:opacity-60 text-white font-medium text-base cursor-pointer"
          >
            {submitting ? "Signing in..." : "Sign in"}
          </button>
        </form>

        <p className="mt-5 text-xs text-ink-muted">
          Once signed in, this till works offline and can be locked/unlocked with a 4-digit PIN.
        </p>
      </div>
    </div>
  );
}
