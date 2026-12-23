import { doc, onSnapshot, serverTimestamp, setDoc, type Unsubscribe } from "firebase/firestore";
import { COLLECTIONS, SETTINGS_DOC_ID, type PaperWidth } from "@dny/shared";
import { db } from "./firebase.js";

export interface ShopSettings {
  shopName: string;
  address: string;
  phone: string;
  receiptFooter: string;
  paperWidth: PaperWidth;
  logoUrl?: string;
}

export const DEFAULT_SHOP_SETTINGS: ShopSettings = {
  shopName: "DNY Wine Hub",
  address: "",
  phone: "",
  receiptFooter: "Thank you for your patronage!",
  paperWidth: "80mm",
};

export function subscribeShopSettings(
  onData: (settings: ShopSettings) => void,
  onError: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    doc(db, COLLECTIONS.settings, SETTINGS_DOC_ID),
    (snapshot) => {
      if (!snapshot.exists()) {
        onData(DEFAULT_SHOP_SETTINGS);
        return;
      }
      const d = snapshot.data();
      onData({
        shopName: String(d.shopName ?? DEFAULT_SHOP_SETTINGS.shopName),
        address: String(d.address ?? ""),
        phone: String(d.phone ?? ""),
        receiptFooter: String(d.receiptFooter ?? DEFAULT_SHOP_SETTINGS.receiptFooter),
        paperWidth: d.paperWidth === "58mm" ? "58mm" : "80mm",
        logoUrl: typeof d.logoUrl === "string" && d.logoUrl.trim() ? d.logoUrl.trim() : undefined,
      });
    },
    onError
  );
}

export async function saveShopSettings(
  settings: ShopSettings,
  ownerUid: string
): Promise<void> {
  const payload: Record<string, unknown> = {
    shopName: settings.shopName.trim() || "DNY Wine Hub",
    address: settings.address.trim(),
    phone: settings.phone.trim(),
    receiptFooter: settings.receiptFooter.trim(),
    paperWidth: settings.paperWidth,
    updatedAt: serverTimestamp(),
    updatedBy: ownerUid,
  };
  if (settings.logoUrl?.trim()) {
    payload.logoUrl = settings.logoUrl.trim();
  }
  await setDoc(doc(db, COLLECTIONS.settings, SETTINGS_DOC_ID), payload, { merge: true });
}
