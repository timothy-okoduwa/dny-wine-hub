import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
  type User,
} from "firebase/auth";
import { doc, onSnapshot } from "firebase/firestore";
import { COLLECTIONS, type UserRole } from "@dny/shared";
import { auth, db } from "../lib/firebase.js";
import { hashPin, verifyPin } from "../lib/pin.js";
import { getLocalTillConfig, saveLocalPinHash } from "../lib/tillConfig.js";

export interface StaffProfile {
  uid: string;
  name: string;
  email: string;
  role: UserRole;
  active: boolean;
}

interface AuthContextValue {
  firebaseUser: User | null;
  profile: StaffProfile | null;
  loading: boolean;
  authError: string | null;
  locked: boolean;
  hasPin: boolean;
  tillId: string;
  setTillIdLocal: (tillId: string) => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  logOut: () => Promise<void>;
  lockScreen: () => void;
  unlockWithPin: (pin: string) => Promise<boolean>;
  setPin: (pin: string) => Promise<void>;
  clearAuthError: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<StaffProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [locked, setLocked] = useState(false);
  const [localPinHash, setLocalPinHash] = useState<string | null>(null);
  const [tillId, setTillId] = useState<string>("T1");

  useEffect(() => {
    void getLocalTillConfig().then((cfg) => {
      setTillId(cfg.tillId);
      setLocalPinHash(cfg.pinHash ?? null);
    });
  }, []);

  useEffect(() => {
    let unsubProfile: (() => void) | null = null;

    const unsubAuth = onAuthStateChanged(auth, (user) => {
      if (unsubProfile) {
        unsubProfile();
        unsubProfile = null;
      }

      setFirebaseUser(user);
      if (!user) {
        setProfile(null);
        setLocked(false);
        setLoading(false);
        return;
      }

      setLoading(true);
      unsubProfile = onSnapshot(
        doc(db, COLLECTIONS.users, user.uid),
        (snapshot) => {
          if (!snapshot.exists()) {
            setAuthError(
              "Your account has no staff profile yet. Ask the shop owner to finish setting it up."
            );
            setProfile(null);
            setLoading(false);
            void signOut(auth);
            return;
          }
          const data = snapshot.data();
          const active = Boolean(data.active);
          if (!active) {
            setAuthError("Your account has been disabled by the shop owner.");
            setProfile(null);
            setLoading(false);
            void signOut(auth);
            return;
          }

          setProfile({
            uid: user.uid,
            name: String(data.name ?? user.displayName ?? "Staff"),
            email: String(data.email ?? user.email ?? ""),
            role: data.role === "owner" ? "owner" : "cashier",
            active: true,
          });
          setAuthError(null);
          setLoading(false);
        },
        (err) => {
          setAuthError(`Could not load your staff profile: ${err.message}`);
          setLoading(false);
        }
      );
    });

    return () => {
      unsubAuth();
      if (unsubProfile) unsubProfile();
    };
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    setAuthError(null);
    await signInWithEmailAndPassword(auth, email.trim(), password);
  }, []);

  const logOut = useCallback(async () => {
    setLocked(false);
    await signOut(auth);
  }, []);

  const lockScreen = useCallback(() => {
    setLocked(true);
  }, []);

  const setPin = useCallback(
    async (pin: string) => {
      if (!firebaseUser) return;
      const digest = await hashPin(pin, firebaseUser.uid);
      await saveLocalPinHash(digest);
      setLocalPinHash(digest);
    },
    [firebaseUser]
  );

  const unlockWithPin = useCallback(
    async (pin: string): Promise<boolean> => {
      if (!firebaseUser || !localPinHash) return false;
      const ok = await verifyPin(pin, firebaseUser.uid, localPinHash);
      if (ok) setLocked(false);
      return ok;
    },
    [firebaseUser, localPinHash]
  );

  const setTillIdLocal = useCallback(async (nextId: string) => {
    const { saveLocalTillId } = await import("../lib/tillConfig.js");
    const saved = await saveLocalTillId(nextId);
    setTillId(saved.tillId);
  }, []);

  const clearAuthError = useCallback(() => setAuthError(null), []);

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        loading,
        authError,
        locked,
        hasPin: Boolean(localPinHash),
        tillId,
        setTillIdLocal,
        signIn,
        logOut,
        lockScreen,
        unlockWithPin,
        setPin,
        clearAuthError,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}
