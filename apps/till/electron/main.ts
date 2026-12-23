import { app, BrowserWindow, ipcMain, net, protocol, type ProtocolResponse } from "electron";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const APP_PROTOCOL = "app";
const APP_HOST = "till";
const isDev = process.env.NODE_ENV === "development" || Boolean(process.env.VITE_DEV_SERVER_URL);

// Register privileged custom protocol BEFORE app is ready.
protocol.registerSchemesAsPrivileged([
  {
    scheme: APP_PROTOCOL,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
    },
  },
]);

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

const DEFAULT_CONFIG: LocalTillConfig = {
  tillId: "T1",
  receiptSequence: 0,
  paperWidth: "80mm",
  autoPrint: true,
};

function getConfigPath(): string {
  return path.join(app.getPath("userData"), "till-config.json");
}

function readLocalConfig(): LocalTillConfig {
  try {
    const raw = fs.readFileSync(getConfigPath(), "utf8");
    const parsed = JSON.parse(raw) as Partial<LocalTillConfig>;
    return {
      ...DEFAULT_CONFIG,
      ...parsed,
      tillId:
        typeof parsed.tillId === "string" && /^[A-Z0-9]{1,8}$/.test(parsed.tillId)
          ? parsed.tillId
          : DEFAULT_CONFIG.tillId,
      receiptSequence:
        typeof parsed.receiptSequence === "number" &&
        Number.isInteger(parsed.receiptSequence) &&
        parsed.receiptSequence >= 0
          ? parsed.receiptSequence
          : 0,
    };
  } catch {
    return { ...DEFAULT_CONFIG };
  }
}

function writeLocalConfig(next: LocalTillConfig): LocalTillConfig {
  const filePath = getConfigPath();
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  // Atomic write via temp file + rename so crashes never corrupt sequence counter.
  const tmpPath = `${filePath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(next, null, 2), "utf8");
  fs.renameSync(tmpPath, filePath);
  return next;
}

function registerAppProtocol(): void {
  const distDir = path.resolve(__dirname, "../dist");

  protocol.handle(APP_PROTOCOL, async (request): Promise<Response> => {
    const url = new URL(request.url);
    if (url.hostname !== APP_HOST) {
      return new Response("Not found", { status: 404 });
    }

    const relativePath = decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname);
    const candidate = path.normalize(path.join(distDir, relativePath));

    // Prevent path traversal outside dist/
    if (!candidate.startsWith(distDir)) {
      return new Response("Forbidden", { status: 403 });
    }

    const target = fs.existsSync(candidate) && fs.statSync(candidate).isFile()
      ? candidate
      : path.join(distDir, "index.html");

    return net.fetch(pathToFileURL(target).toString()) as Promise<Response & ProtocolResponse>;
  });
}

function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 1024,
    minHeight: 720,
    backgroundColor: "#F6F7F8",
    title: "DNY Wine Hub — Till",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });

  if (isDev && process.env.VITE_DEV_SERVER_URL) {
    void win.loadURL(process.env.VITE_DEV_SERVER_URL);
  } else {
    void win.loadURL(`${APP_PROTOCOL}://${APP_HOST}/index.html`);
  }

  return win;
}

function registerIpcHandlers(): void {
  ipcMain.handle("till:getConfig", () => readLocalConfig());

  ipcMain.handle("till:setTillId", (_event, rawTillId: unknown) => {
    if (typeof rawTillId !== "string") {
      throw new Error("Invalid till ID");
    }
    const normalized = rawTillId.trim().toUpperCase();
    if (!/^[A-Z0-9]{1,8}$/.test(normalized)) {
      throw new Error("Till ID must be 1–8 uppercase letters or digits (e.g. T1, T2).");
    }
    const current = readLocalConfig();
    return writeLocalConfig({ ...current, tillId: normalized });
  });

  ipcMain.handle("till:nextReceiptSequence", () => {
    const current = readLocalConfig();
    const nextSequence = current.receiptSequence + 1;
    const saved = writeLocalConfig({ ...current, receiptSequence: nextSequence });
    return { tillId: saved.tillId, sequence: saved.receiptSequence };
  });

  ipcMain.handle("till:setPinHash", (_event, pinHash: unknown) => {
    const current = readLocalConfig();
    if (pinHash === null) {
      const next = { ...current };
      delete next.pinHash;
      return writeLocalConfig(next);
    }
    if (typeof pinHash !== "string" || pinHash.length < 16 || pinHash.length > 256) {
      throw new Error("Invalid PIN hash");
    }
    return writeLocalConfig({ ...current, pinHash });
  });

  ipcMain.handle("till:setPrinterPrefs", (_event, prefs: unknown) => {
    const current = readLocalConfig();
    const parsed = (prefs ?? {}) as {
      selectedPrinter?: unknown;
      paperWidth?: unknown;
      autoPrint?: unknown;
    };
    const next: LocalTillConfig = { ...current };
    if (typeof parsed.selectedPrinter === "string") {
      next.selectedPrinter = parsed.selectedPrinter;
    }
    if (parsed.paperWidth === "80mm" || parsed.paperWidth === "58mm") {
      next.paperWidth = parsed.paperWidth;
    }
    if (typeof parsed.autoPrint === "boolean") {
      next.autoPrint = parsed.autoPrint;
    }
    return writeLocalConfig(next);
  });

  ipcMain.handle("till:listPrinters", async (event): Promise<PrinterSummary[]> => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win) return [];
    const printers = await win.webContents.getPrintersAsync();
    return printers.map((p) => ({
      name: p.name,
      displayName: p.displayName || p.name,
      isDefault: false,
    }));
  });

  ipcMain.handle("till:getAutoStart", (): boolean => {
    return app.getLoginItemSettings().openAtLogin;
  });

  ipcMain.handle("till:setAutoStart", (_event, enabled: unknown): boolean => {
    const openAtLogin = Boolean(enabled);
    app.setLoginItemSettings({ openAtLogin });
    return app.getLoginItemSettings().openAtLogin;
  });

  ipcMain.handle(
    "till:printHtml",
    async (
      _event,
      payload: unknown
    ): Promise<{ ok: boolean; error?: string }> => {
      const { html, deviceName } = (payload ?? {}) as {
        html?: unknown;
        deviceName?: unknown;
      };
      if (typeof html !== "string" || !html.trim()) {
        return { ok: false, error: "Empty receipt HTML." };
      }

      const printWin = new BrowserWindow({
        show: false,
        width: 420,
        height: 800,
        webPreferences: {
          contextIsolation: true,
          nodeIntegration: false,
          sandbox: true,
        },
      });

      try {
        await printWin.loadURL(
          `data:text/html;charset=utf-8,${encodeURIComponent(html)}`
        );

        const result = await new Promise<{ ok: boolean; error?: string }>((resolve) => {
          printWin.webContents.print(
            {
              silent: true,
              printBackground: true,
              deviceName:
                typeof deviceName === "string" && deviceName.trim()
                  ? deviceName.trim()
                  : undefined,
              margins: { marginType: "none" },
            },
            (success, failureReason) => {
              if (success) {
                resolve({ ok: true });
              } else {
                resolve({
                  ok: false,
                  error: failureReason || "Printer rejected the job.",
                });
              }
            }
          );
        });

        return result;
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : String(err),
        };
      } finally {
        if (!printWin.isDestroyed()) {
          printWin.close();
        }
      }
    }
  );
}

app.whenReady().then(() => {
  registerAppProtocol();
  registerIpcHandlers();
  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});
