import type { LocalTillConfig, PrinterSummary } from "../electron/preload.js";

export interface TillBridgeApi {
  getConfig: () => Promise<LocalTillConfig>;
  setTillId: (tillId: string) => Promise<LocalTillConfig>;
  nextReceiptSequence: () => Promise<{ tillId: string; sequence: number }>;
  setPinHash: (pinHash: string | null) => Promise<LocalTillConfig>;
  setPrinterPrefs: (prefs: {
    selectedPrinter?: string;
    paperWidth?: "80mm" | "58mm";
    autoPrint?: boolean;
  }) => Promise<LocalTillConfig>;
  listPrinters: () => Promise<PrinterSummary[]>;
  getAutoStart: () => Promise<boolean>;
  setAutoStart: (enabled: boolean) => Promise<boolean>;
  printHtml: (payload: {
    html: string;
    deviceName?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
}

declare global {
  interface Window {
    tillApi?: TillBridgeApi;
  }
}

export {};
