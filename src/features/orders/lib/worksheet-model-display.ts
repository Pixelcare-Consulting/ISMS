/**
 * Name shown under the SKU.
 * When the stored name repeats the code at the end, the code is not shown twice.
 */
/** Badge on a create-order row that is not on the branch shelf plan. */
export const OFF_SHELF_PLAN_LABEL = "Not on Planogram";

export function offShelfPlanLabel(onPlanogram: boolean): string | null {
  return onPlanogram ? null : OFF_SHELF_PLAN_LABEL;
}

export function displayModelName(skuCode: string, name: string): string {
  const code = skuCode.trim();
  const label = name.trim();
  if (!code || !label) return label;
  if (label.toLowerCase() === code.toLowerCase()) return "";
  if (!label.toLowerCase().endsWith(code.toLowerCase())) return label;
  return label
    .slice(0, label.length - code.length)
    .replace(/[\s\-–—/|]+$/u, "")
    .trim();
}
