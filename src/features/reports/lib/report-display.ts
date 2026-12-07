import { manilaDateTime } from "@/features/orders/utils/manila-calendar";
import { decimalToNumber } from "@/lib/database/decimal";

export function reportPersonName(
  person: { name?: string | null; email?: string | null } | null | undefined,
): string {
  const name = person?.name?.trim() ?? "";
  if (name.length > 0) return name;
  return person?.email?.trim() ?? "";
}

/** Download model column: the SKU code, or the name when that code is blank. */
export function reportModelName(
  model: { name?: string | null; skuCode?: string | null } | null | undefined,
): string {
  if (!model) return "";
  const skuCode = model.skuCode?.trim() ?? "";
  if (skuCode.length > 0) return skuCode;
  return model.name?.trim() ?? "";
}

/** Blank when the amount was never stored. Zero stays `0.00`. */
export function reportMoney(
  value: { toString(): string } | number | null | undefined,
): string {
  if (value == null) return "";
  const amount = decimalToNumber(value);
  if (!Number.isFinite(amount)) return "";
  return amount.toFixed(2);
}

export function reportDate(value: Date | null | undefined): string {
  if (!value) return "";
  return manilaDateTime(value).date;
}

export function reportDateTime(value: Date | null | undefined): string {
  if (!value) return "";
  return manilaDateTime(value).dateTime;
}

export function reportPeriodLabel(from?: string, to?: string): string {
  const start = from?.trim() ?? "";
  const end = to?.trim() ?? "";
  if (start && end) return `${start} to ${end}`;
  if (start) return `From ${start}`;
  if (end) return `Through ${end}`;
  return "All dates";
}
