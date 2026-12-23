/**
 * Receipt number and till ID formatting helpers.
 * Format: "<TILL_ID>-<6-digit sequence>" e.g. "T1-000042" or "T2-000001".
 * Because each till owns its own prefix and persists sequence locally,
 * two tills selling offline can never generate the same receipt number.
 */

export const TILL_ID_REGEX = /^[A-Z0-9]{1,8}$/;

export function normalizeTillId(raw: string): string {
  const normalized = raw.trim().toUpperCase();
  if (!TILL_ID_REGEX.test(normalized)) {
    throw new Error(
      `Invalid till ID "${raw}". Use 1–8 uppercase letters or digits (e.g., T1, T2).`
    );
  }
  return normalized;
}

export function formatReceiptNumber(tillId: string, sequence: number): string {
  const normalized = normalizeTillId(tillId);
  if (!Number.isInteger(sequence) || sequence < 1) {
    throw new Error(`Receipt sequence must be a positive integer, got: ${sequence}`);
  }
  return `${normalized}-${String(sequence).padStart(6, "0")}`;
}
