/**
 * How an approved order is cut into SAP documents. The client's pre-printed DR form holds
 * 30 serial numbers and prints once per SAP document, so a larger order is split. Pure, so
 * reports can replay the split to tell which document each line went on.
 */

export const SAP_ORDER_DOC_MAX_UNITS = 30;

/**
 * Lines grouped into documents of at most `SAP_ORDER_DOC_MAX_UNITS` units, filled in order.
 * A line that does not fit is split, its remainder opening the next document.
 */
export function splitOrderLines<T extends { quantity: number }>(lines: readonly T[]): T[][] {
  const parts: T[][] = [];
  let room = 0;
  for (const line of lines) {
    let remaining = line.quantity;
    while (remaining > 0) {
      if (room === 0) {
        parts.push([]);
        room = SAP_ORDER_DOC_MAX_UNITS;
      }
      const quantity = Math.min(remaining, room);
      parts[parts.length - 1].push({ ...line, quantity });
      remaining -= quantity;
      room -= quantity;
    }
  }
  return parts;
}
