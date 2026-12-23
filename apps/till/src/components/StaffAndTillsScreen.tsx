import { useEffect, useState, type FormEvent } from "react";
import { Monitor, UserPlus, WifiOff } from "lucide-react";
import {
  collection,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from "firebase/firestore";
import { COLLECTIONS, normalizeTillId, type UserRole } from "@dny/shared";
import { createStaffAccount, db } from "../lib/firebase.js";
import { useAuth } from "../context/AuthContext.js";
import { useOnlineStatus } from "../lib/useOnlineStatus.js";

interface StaffRow {
  uid: string;
  name: string;
  email: string;
  role: UserRole;
  active: boolean;
}

interface TillRow {
  id: string;
  label: string;
  active: boolean;
}

export function StaffAndTillsScreen({
  onMessage,
  onSyncError,
}: {
  onMessage: (msg: string) => void;
  onSyncError: (err: Error) => void;
}) {
  const { profile, tillId, setTillIdLocal } = useAuth();
  const online = useOnlineStatus();

  const [staff, setStaff] = useState<StaffRow[]>([]);
  const [tills, setTills] = useState<TillRow[]>([]);

  const [newName, setNewName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newRole, setNewRole] = useState<UserRole>("cashier");
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [newTillId, setNewTillId] = useState("");
  const [newTillLabel, setNewTillLabel] = useState("");
  const [tillError, setTillError] = useState<string | null>(null);

  useEffect(() => {
    const unsubUsers = onSnapshot(
      query(collection(db, COLLECTIONS.users), orderBy("name", "asc")),
      (snap) => {
        setStaff(
          snap.docs.map((d) => ({
            uid: d.id,
            name: String(d.data().name ?? ""),
            email: String(d.data().email ?? ""),
            role: d.data().role === "owner" ? "owner" : "cashier",
            active: d.data().active !== false,
          }))
        );
      },
      (err) => onSyncError(err)
    );

    const unsubTills = onSnapshot(
      collection(db, COLLECTIONS.tills),
      (snap) => {
        setTills(
          snap.docs.map((d) => ({
            id: d.id,
            label: String(d.data().label ?? d.id),
            active: d.data().active !== false,
          }))
        );
      },
      (err) => onSyncError(err)
    );

    return () => {
      unsubUsers();
      unsubTills();
    };
  }, [onSyncError]);

  async function handleCreateStaff(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    if (!online) {
      setFormError("Internet is required to create a new staff account.");
      return;
    }
    if (newPassword.length < 6) {
      setFormError("Password must be at least 6 characters.");
      return;
    }

    setCreating(true);
    try {
      await createStaffAccount({
        name: newName,
        email: newEmail,
        password: newPassword,
        role: newRole,
      });
      onMessage(`Created ${newRole} account for ${newName.trim()} (${newEmail.trim()}).`);
      setNewName("");
      setNewEmail("");
      setNewPassword("");
      setNewRole("cashier");
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code ?? "";
      if (code === "auth/email-already-in-use") {
        setFormError("That email is already registered.");
      } else {
        setFormError(err instanceof Error ? err.message : "Could not create account.");
      }
    } finally {
      setCreating(false);
    }
  }

  function toggleStaffActive(member: StaffRow) {
    if (member.uid === profile?.uid) return;
    updateDoc(doc(db, COLLECTIONS.users, member.uid), {
      active: !member.active,
      updatedAt: serverTimestamp(),
    })
      .then(() => {
        onMessage(
          `${member.name} has been ${member.active ? "disabled" : "re-enabled"}.`
        );
      })
      .catch((err: unknown) => {
        onSyncError(err instanceof Error ? err : new Error(String(err)));
      });
  }

  async function handleRegisterTill(e: FormEvent) {
    e.preventDefault();
    setTillError(null);
    try {
      const normalized = normalizeTillId(newTillId);
      await setDoc(
        doc(db, COLLECTIONS.tills, normalized),
        {
          label: newTillLabel.trim() || `Till ${normalized}`,
          active: true,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      onMessage(`Registered till ${normalized}.`);
      setNewTillId("");
      setNewTillLabel("");
    } catch (err) {
      setTillError(err instanceof Error ? err.message : "Invalid till ID.");
    }
  }

  async function handleSelectThisTill(nextId: string) {
    try {
      await setTillIdLocal(nextId);
      onMessage(`This machine is now configured as Till ${nextId}.`);
    } catch (err) {
      setTillError(err instanceof Error ? err.message : "Could not update local till ID.");
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-ink">Staff & Tills</h1>
        <p className="text-sm text-ink-muted">
          Add cashier accounts for new machines without signing yourself out, disable staff, and assign this machine&apos;s till ID.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Create staff account */}
        <section className="bg-surface border border-border rounded-lg p-5">
          <div className="flex items-center gap-2 mb-4">
            <UserPlus className="w-5 h-5 text-wine" />
            <h2 className="text-base font-semibold text-ink">Add staff account</h2>
          </div>

          {!online && (
            <div className="mb-3 flex items-center gap-2 rounded-md border border-warn bg-warn-soft px-3 py-2 text-sm text-warn">
              <WifiOff className="w-4 h-4 shrink-0" />
              Internet is required to create new accounts.
            </div>
          )}

          {formError && (
            <div className="mb-3 rounded-md border border-danger bg-danger-soft px-3 py-2 text-sm text-danger">
              {formError}
            </div>
          )}

          <form onSubmit={handleCreateStaff} className="space-y-3">
            <div>
              <label className="block text-sm font-medium text-ink mb-1">Full name</label>
              <input
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g. Chidinma Okafor"
                className="w-full h-12 px-3 rounded-md border border-border bg-surface text-ink text-sm"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-ink mb-1">Email</label>
              <input
                type="email"
                required
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                placeholder="cashier2@dnywinehub.com"
                className="w-full h-12 px-3 rounded-md border border-border bg-surface text-ink text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-medium text-ink mb-1">Password</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Min 6 characters"
                  className="w-full h-12 px-3 rounded-md border border-border bg-surface text-ink text-sm"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-ink mb-1">Role</label>
                <select
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as UserRole)}
                  className="w-full h-12 px-3 rounded-md border border-border bg-surface text-ink text-sm"
                >
                  <option value="cashier">Cashier</option>
                  <option value="owner">Owner</option>
                </select>
              </div>
            </div>

            <button
              type="submit"
              disabled={creating || !online}
              className="w-full h-12 rounded-md bg-wine hover:bg-wine-hover disabled:opacity-50 text-white text-sm font-medium cursor-pointer"
            >
              {creating ? "Creating account..." : "Create staff account"}
            </button>
          </form>
        </section>

        {/* Register & assign tills */}
        <section className="bg-surface border border-border rounded-lg p-5">
          <div className="flex items-center gap-2 mb-4">
            <Monitor className="w-5 h-5 text-wine" />
            <h2 className="text-base font-semibold text-ink">Till machines</h2>
          </div>

          <div className="mb-4 rounded-md bg-canvas border border-border p-3 text-sm">
            This machine is currently set to{" "}
            <span className="font-semibold text-wine">{tillId}</span>. Receipt numbers generated here will start with{" "}
            <span className="font-mono text-xs bg-surface px-1.5 py-0.5 rounded border border-border">
              {tillId}-000001
            </span>.
          </div>

          {tillError && (
            <div className="mb-3 rounded-md border border-danger bg-danger-soft px-3 py-2 text-sm text-danger">
              {tillError}
            </div>
          )}

          <div className="space-y-2 mb-4">
            {tills.map((t) => (
              <div
                key={t.id}
                className="flex items-center justify-between gap-3 rounded-md border border-border px-3 py-2.5"
              >
                <div>
                  <div className="font-medium text-sm text-ink">
                    {t.id} · {t.label}
                  </div>
                </div>
                {tillId === t.id ? (
                  <span className="px-2.5 py-1 rounded bg-ok-soft text-ok text-xs font-medium">
                    This machine
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleSelectThisTill(t.id)}
                    className="h-10 px-3 rounded-md border border-border hover:bg-surface-muted text-xs font-medium cursor-pointer"
                  >
                    Use here
                  </button>
                )}
              </div>
            ))}
          </div>

          <form onSubmit={handleRegisterTill} className="pt-3 border-t border-border space-y-2.5">
            <div className="grid grid-cols-3 gap-2">
              <input
                type="text"
                required
                value={newTillId}
                onChange={(e) => setNewTillId(e.target.value.toUpperCase())}
                placeholder="ID e.g. T3"
                maxLength={8}
                className="h-12 px-3 rounded-md border border-border bg-surface text-ink text-sm uppercase"
              />
              <input
                type="text"
                value={newTillLabel}
                onChange={(e) => setNewTillLabel(e.target.value)}
                placeholder="Label (optional)"
                className="col-span-2 h-12 px-3 rounded-md border border-border bg-surface text-ink text-sm"
              />
            </div>
            <button
              type="submit"
              className="w-full h-12 rounded-md border border-border bg-surface hover:bg-surface-muted text-sm font-medium cursor-pointer"
            >
              Register till ID
            </button>
          </form>
        </section>
      </div>

      {/* Staff list */}
      <section className="bg-surface border border-border rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-border">
          <h2 className="text-base font-semibold text-ink">Staff accounts ({staff.length})</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left border-collapse">
            <thead className="bg-surface-muted border-b border-border text-ink-muted">
              <tr>
                <th className="py-3 px-4 font-medium">Name</th>
                <th className="py-3 px-4 font-medium">Email</th>
                <th className="py-3 px-4 font-medium">Role</th>
                <th className="py-3 px-4 font-medium">Status</th>
                <th className="py-3 px-4 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {staff.map((m) => (
                <tr key={m.uid} className="hover:bg-canvas">
                  <td className="py-3 px-4 font-medium text-ink">{m.name}</td>
                  <td className="py-3 px-4 text-ink-muted">{m.email}</td>
                  <td className="py-3 px-4 capitalize text-ink">{m.role}</td>
                  <td className="py-3 px-4">
                    {m.active ? (
                      <span className="inline-flex px-2.5 py-1 rounded-md bg-ok-soft text-ok text-xs font-medium">
                        Active
                      </span>
                    ) : (
                      <span className="inline-flex px-2.5 py-1 rounded-md bg-danger-soft text-danger text-xs font-medium">
                        Disabled
                      </span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-right">
                    {m.uid === profile?.uid ? (
                      <span className="text-xs text-ink-muted">You</span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => toggleStaffActive(m)}
                        className={`h-10 px-3 rounded-md border text-xs font-medium cursor-pointer ${
                          m.active
                            ? "border-border text-danger hover:bg-danger-soft"
                            : "border-border text-ok hover:bg-ok-soft"
                        }`}
                      >
                        {m.active ? "Disable" : "Re-enable"}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
