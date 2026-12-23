import { normalizeTillId } from "@dny/shared";
import type { LocalTillConfig } from "../../electron/preload.js";

const STORAGE_KEY = "dny_till_local_config";

function readBrowserConfig(): LocalTillConfig {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return {
        tillId: (import.meta.env.VITE_DEFAULT_TILL_ID as string | undefined) || "T1",
        receiptSequence: 0,
        paperWidth: "80mm",
      };
    }
    return JSON.parse(raw) as LocalTillConfig;
  } catch {
    return { tillId: "T1", receiptSequence: 0, paperWidth: "80mm" };
  }
}

function writeBrowserConfig(config: LocalTillConfig): LocalTillConfig {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
  return config;
}

export async function getLocalTillConfig(): Promise<LocalTillConfig> {
  if (window.tillApi) {
    return window.tillApi.getConfig();
  }
  return readBrowserConfig();
}

export async function saveLocalTillId(rawTillId: string): Promise<LocalTillConfig> {
  const normalized = normalizeTillId(rawTillId);
  if (window.tillApi) {
    return window.tillApi.setTillId(normalized);
  }
  const current = readBrowserConfig();
  return writeBrowserConfig({ ...current, tillId: normalized });
}

export async function saveLocalPinHash(pinHash: string | null): Promise<LocalTillConfig> {
  if (window.tillApi) {
    return window.tillApi.setPinHash(pinHash);
  }
  const current = readBrowserConfig();
  const next = { ...current };
  if (pinHash === null) {
    delete next.pinHash;
  } else {
    next.pinHash = pinHash;
  }
  return writeBrowserConfig(next);
}

export async function getNextLocalReceiptSequence(): Promise<{ tillId: string; sequence: number }> {
  if (window.tillApi) {
    return window.tillApi.nextReceiptSequence();
  }
  const current = readBrowserConfig();
  const nextSeq = current.receiptSequence + 1;
  writeBrowserConfig({ ...current, receiptSequence: nextSeq });
  return { tillId: current.tillId, sequence: nextSeq };
}

export async function saveLocalPrinterPrefs(prefs: {
  selectedPrinter?: string;
  paperWidth?: "80mm" | "58mm";
  autoPrint?: boolean;
}): Promise<LocalTillConfig> {
  if (window.tillApi) {
    return window.tillApi.setPrinterPrefs(prefs);
  }
  const current = readBrowserConfig();
  return writeBrowserConfig({ ...current, ...prefs });
}
