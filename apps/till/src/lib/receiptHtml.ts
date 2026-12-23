import {
  formatNaira,
  formatReceiptDateTime,
  type PaperWidth,
  type SalePayment,
} from "@dny/shared";
import type { ShopSettings } from "./settings.js";

export interface ReceiptLine {
  name: string;
  packName?: string;
  qty: number;
  price: number; // integer kobo
  lineTotal: number; // integer kobo
}

export interface PrintableReceiptData {
  receiptNo: string;
  tillId: string;
  cashierName: string;
  createdAt: Date;
  items: ReceiptLine[];
  subtotal: number;
  discount: number;
  total: number;
  payments: SalePayment[];
  change: number;
  status?: "completed" | "void";
  isReprint?: boolean;
  isTest?: boolean;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Generates self-contained thermal receipt HTML tuned for 80mm or 58mm paper.
 */
export function buildReceiptHtml(
  receipt: PrintableReceiptData,
  settings: ShopSettings,
  paperWidth: PaperWidth
): string {
  const widthMm = paperWidth === "58mm" ? 58 : 80;
  const contentMm = paperWidth === "58mm" ? 50 : 72;
  const baseFontPx = paperWidth === "58mm" ? 11 : 12;

  const linesHtml = receipt.items
    .map((item) => {
      const title = item.packName
        ? `${escapeHtml(item.name)} (${escapeHtml(item.packName)})`
        : escapeHtml(item.name);
      return `
        <tr>
          <td class="item-name" colspan="2">${title}</td>
        </tr>
        <tr class="item-meta">
          <td>${item.qty} × ${escapeHtml(formatNaira(item.price))}</td>
          <td class="num">${escapeHtml(formatNaira(item.lineTotal))}</td>
        </tr>
      `;
    })
    .join("");

  const paymentsHtml = receipt.payments
    .map(
      (p) => `
      <tr>
        <td style="text-transform:capitalize;">${escapeHtml(p.method)}</td>
        <td class="num">${escapeHtml(formatNaira(p.amount))}</td>
      </tr>
    `
    )
    .join("");

  return `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Receipt ${escapeHtml(receipt.receiptNo)}</title>
  <style>
    @page {
      size: ${widthMm}mm auto;
      margin: 0;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0 auto;
      padding: 4mm 3mm 8mm;
      width: ${contentMm}mm;
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, "Courier New", monospace;
      font-size: ${baseFontPx}px;
      line-height: 1.35;
      color: #000;
      background: #fff;
    }
    .center { text-align: center; }
    .shop-name { font-size: ${baseFontPx + 3}px; font-weight: 700; margin: 0 0 2px; }
    .muted { font-size: ${baseFontPx - 1}px; color: #222; }
    .logo { max-width: 32mm; max-height: 16mm; object-fit: contain; margin: 0 auto 4px; display: block; }
    .divider { border-top: 1px dashed #000; margin: 6px 0; }
    table { width: 100%; border-collapse: collapse; }
    td { padding: 1px 0; vertical-align: top; }
    .num { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
    .item-name { font-weight: 600; padding-top: 3px; }
    .item-meta td { font-size: ${baseFontPx - 1}px; padding-bottom: 2px; }
    .total-row td { font-size: ${baseFontPx + 3}px; font-weight: 700; padding-top: 4px; }
    .badge {
      border: 1px solid #000;
      display: inline-block;
      padding: 1px 6px;
      font-weight: 700;
      margin: 4px 0;
      font-size: ${baseFontPx - 1}px;
    }
  </style>
</head>
<body>
  <div class="center">
    ${settings.logoUrl ? `<img class="logo" src="${escapeHtml(settings.logoUrl)}" alt="" />` : ""}
    <div class="shop-name">${escapeHtml(settings.shopName)}</div>
    ${settings.address ? `<div class="muted">${escapeHtml(settings.address)}</div>` : ""}
    ${settings.phone ? `<div class="muted">Tel: ${escapeHtml(settings.phone)}</div>` : ""}
    ${receipt.isTest ? `<div class="badge">TEST PRINT (${paperWidth})</div>` : ""}
    ${receipt.isReprint ? `<div class="badge">REPRINT</div>` : ""}
    ${receipt.status === "void" ? `<div class="badge">VOIDED SALE</div>` : ""}
  </div>

  <div class="divider"></div>

  <table>
    <tr><td>Receipt</td><td class="num">${escapeHtml(receipt.receiptNo)}</td></tr>
    <tr><td>Date</td><td class="num">${escapeHtml(formatReceiptDateTime(receipt.createdAt))}</td></tr>
    <tr><td>Till / Staff</td><td class="num">${escapeHtml(receipt.tillId)} · ${escapeHtml(receipt.cashierName)}</td></tr>
  </table>

  <div class="divider"></div>

  <table>
    ${linesHtml}
  </table>

  <div class="divider"></div>

  <table>
    <tr>
      <td>Subtotal</td>
      <td class="num">${escapeHtml(formatNaira(receipt.subtotal))}</td>
    </tr>
    ${
      receipt.discount > 0
        ? `<tr><td>Discount</td><td class="num">-${escapeHtml(formatNaira(receipt.discount))}</td></tr>`
        : ""
    }
    <tr class="total-row">
      <td>TOTAL</td>
      <td class="num">${escapeHtml(formatNaira(receipt.total))}</td>
    </tr>
  </table>

  <div class="divider"></div>

  <table>
    ${paymentsHtml}
    <tr>
      <td><strong>Change</strong></td>
      <td class="num"><strong>${escapeHtml(formatNaira(receipt.change))}</strong></td>
    </tr>
  </table>

  <div class="divider"></div>

  <div class="center muted">
    ${escapeHtml(settings.receiptFooter || "Thank you for your patronage!")}
  </div>
</body>
</html>`;
}

export function buildTestReceiptData(
  tillId: string,
  cashierName: string
): PrintableReceiptData {
  return {
    receiptNo: `${tillId}-TEST`,
    tillId,
    cashierName,
    createdAt: new Date(),
    items: [
      {
        name: "Sample Red Wine",
        qty: 1,
        price: 950000,
        lineTotal: 950000,
      },
      {
        name: "Heineken Lager",
        packName: "Crate (12)",
        qty: 1,
        price: 1380000,
        lineTotal: 1380000,
      },
    ],
    subtotal: 2330000,
    discount: 0,
    total: 2330000,
    payments: [{ method: "cash", amount: 2500000 }],
    change: 170000,
    isTest: true,
  };
}

/**
 * Sends receipt HTML to the selected printer silently in Electron.
 * Falls back to a hidden iframe print dialog in browser dev mode.
 * Never throws: returns { ok, error } so a print failure never loses a sale.
 */
export async function printReceiptHtml(
  html: string,
  deviceName?: string
): Promise<{ ok: boolean; error?: string }> {
  try {
    if (window.tillApi) {
      return await window.tillApi.printHtml({ html, deviceName });
    }

    // Browser dev fallback
    const iframe = document.createElement("iframe");
    iframe.style.position = "fixed";
    iframe.style.right = "0";
    iframe.style.bottom = "0";
    iframe.style.width = "0";
    iframe.style.height = "0";
    iframe.style.border = "0";
    document.body.appendChild(iframe);

    await new Promise<void>((resolve) => {
      iframe.onload = () => resolve();
      iframe.srcdoc = html;
    });

    iframe.contentWindow?.focus();
    iframe.contentWindow?.print();
    setTimeout(() => iframe.remove(), 1000);
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
