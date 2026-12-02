/** Sentinel for sales encode when the real serial is not known yet. */
export const TO_FOLLOW_SERIAL_ID = "TO-FOLLOW";
export const TO_FOLLOW_SERIAL_LABEL = "TO-FOLLOW";

/** True when the picker value is the TO-FOLLOW placeholder (not a DB serial id). */
export function isToFollowSerial(value: string | null | undefined): boolean {
  return value === TO_FOLLOW_SERIAL_ID;
}

/** Shown when Reserved is on and a line is still the TO-FOLLOW placeholder. */
export const RESERVED_SALE_NEEDS_REAL_SERIAL = "A reserved sale needs a real serial.";

/**
 * True for a missing serial or the TO-FOLLOW picker value.
 * Saved TO-FOLLOW lines store a null serial; the form still sends the placeholder id.
 */
export function isPlaceholderSaleSerial(value: string | null | undefined): boolean {
  return !value || isToFollowSerial(value);
}
