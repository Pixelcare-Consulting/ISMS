/** Text rules for the ATR / ODRF print-out, kept apart from the PDF layout so they can be tested. */

import { manilaTodayIso } from "@/features/orders/utils/manila-calendar";
import { returnInventoryTypeLabel } from "@/features/sales/constants/process-return";

const MANILA_TZ = "Asia/Manila";

/** The ATR is valid this many days from the day it is issued (return instruction no. 1). */
export const ATR_VALID_DAYS = 15;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Manila calendar date as MM/DD/YYYY, the ATR's date style. */
export function formatAtrDate(value: Date | null | undefined): string {
  if (!value) return "";
  return new Intl.DateTimeFormat("en-US", {
    timeZone: MANILA_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(value);
}

/** Manila calendar date as "December 02, 2026", the ODRF's date style. */
export function formatOdrfDate(value: Date | null | undefined): string {
  if (!value) return "";
  return new Intl.DateTimeFormat("en-US", {
    timeZone: MANILA_TZ,
    year: "numeric",
    month: "long",
    day: "2-digit",
  }).format(value);
}

/** Last day the ATR can be used: {@link ATR_VALID_DAYS} days after it is issued. */
export function atrValidUntil(issuedAt: Date): Date {
  return new Date(issuedAt.getTime() + ATR_VALID_DAYS * DAY_MS);
}

/**
 * Control number shared by the ATR and the ODRF of one request, printed as `ATR#YYMMDD-XXXX` and
 * `ODRF#YYMMDD-XXXX`: the Manila issue date and the request's running number for that day.
 */
export function atrOdrfControlNo(issuedAt: Date, sequence: number): string {
  const yymmdd = manilaTodayIso(issuedAt).slice(2).replace(/-/g, "");
  const serial = String(Math.max(1, Math.trunc(sequence))).padStart(4, "0");
  return `${yymmdd}-${serial}`;
}

/**
 * Inventory type the returned unit goes back as: the class picked in Process Return, else from
 * the stock status (good stock is Class A).
 */
export function atrOdrfInventoryType(
  stockStatusCode: string | null | undefined,
  inventoryType?: string | null,
): string {
  const picked = returnInventoryTypeLabel(inventoryType);
  if (picked) return picked.toUpperCase();
  return stockStatusCode === "DEF" ? "DEFECTIVE" : "CLASS A";
}

export interface AtrOdrfModelRef {
  skuCode: string | null;
  name: string | null;
}

/** The model as the ATR names it: its name, else its SKU. */
export function atrModelName(model: AtrOdrfModelRef | null | undefined): string {
  return model?.name?.trim() || model?.skuCode?.trim() || "";
}

/** The model as the ODRF lists it: its SKU, else its name. */
export function odrfModelCode(model: AtrOdrfModelRef | null | undefined): string {
  return model?.skuCode?.trim() || model?.name?.trim() || "";
}

/** "Name (email)", or whichever of the two is known. */
export function personWithEmail(name: string | null | undefined, email: string | null | undefined): string {
  const who = name?.trim() ?? "";
  const mail = email?.trim() ?? "";
  if (who && mail && who !== mail) return `${who} (${mail})`;
  return who || mail;
}

const PHONE = String.raw`([+(0-9][0-9()+\s-]{5,}[0-9])`;
/** In order of preference: a listed hotline, else the telephone number (never the fax). */
const HOTLINE_PATTERNS = [
  new RegExp(String.raw`hotline[^0-9(+]*${PHONE}`, "i"),
  new RegExp(String.raw`\btel(?:ephone)?\b\.?\s*(?:no\b\.?|number)?[^a-z0-9(+]*${PHONE}`, "i"),
];

/** The customer service hotline from the Company Settings header lines, when a number is listed. */
export function hotlineFromLetterhead(lines: readonly string[]): string | null {
  for (const pattern of HOTLINE_PATTERNS) {
    for (const line of lines) {
      const match = pattern.exec(line);
      if (match?.[1]) return match[1].trim();
    }
  }
  return null;
}
