import { wholeDaysBetween } from "@/features/inventory/utils/sku-series";

/** Ageing threshold on the Ageing Report sheet. */
export const REPORT_AGEING_THRESHOLD_DAYS = 180;

/** Whole days from the anchor to the report date. Never negative. */
export function reportAgeingDays(from: Date, reportDate: Date = new Date()): number {
  return wholeDaysBetween(from, reportDate);
}

/**
 * Days until the unit reaches {@link REPORT_AGEING_THRESHOLD_DAYS}.
 * Negative once the age is already past that threshold.
 */
export function daysUntilAgeing(ageDays: number): number {
  return REPORT_AGEING_THRESHOLD_DAYS - ageDays;
}

/**
 * Age counts from the latest delivery receipt date.
 * When that date is missing, use the inventory row's createdAt.
 */
export function reportAgeingAnchor(
  deliveryDate: Date | null | undefined,
  inventoryCreatedAt: Date,
): Date {
  return deliveryDate ?? inventoryCreatedAt;
}
