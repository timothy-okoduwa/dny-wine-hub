import { contextBridge, ipcRenderer } from "electron";

export interface LocalTillConfig {
  tillId: string;
  receiptSequence: number;
  selectedPrinter?: string;
  paperWidth?: "80mm" | "58mm";
  autoPrint?: boolean;
  pinHash?: string;
}

export interface PrinterSummary {
  name: string;
  displayName: string;
  isDefault: boolean;
}

const tillApi = {
  getConfig: (): Promise<LocalTillConfig> => ipcRenderer.invoke("till:getConfig"),
  setTillId: (tillId: string): Promise<LocalTillConfig> =>
    ipcRenderer.invoke("till:setTillId", tillId),
  nextReceiptSequence: (): Promise<{ tillId: string; sequence: number }> =>
    ipcRenderer.invoke("till:nextReceiptSequence"),
  setPinHash: (pinHash: string | null): Promise<LocalTillConfig> =>
    ipcRenderer.invoke("till:setPinHash", pinHash),
  setPrinterPrefs: (prefs: {
    selectedPrinter?: string;
    paperWidth?: "80mm" | "58mm";
    autoPrint?: boolean;
  }): Promise<LocalTillConfig> => ipcRenderer.invoke("till:setPrinterPrefs", prefs),
  listPrinters: (): Promise<PrinterSummary[]> => ipcRenderer.invoke("till:listPrinters"),
  getAutoStart: (): Promise<boolean> => ipcRenderer.invoke("till:getAutoStart"),
  setAutoStart: (enabled: boolean): Promise<boolean> =>
    ipcRenderer.invoke("till:setAutoStart", enabled),
  printHtml: (payload: {
    html: string;
    deviceName?: string;
  }): Promise<{ ok: boolean; error?: string }> =>
    ipcRenderer.invoke("till:printHtml", payload),
};

contextBridge.exposeInMainWorld("tillApi", tillApi);
