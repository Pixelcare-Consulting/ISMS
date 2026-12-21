import { z } from "zod";

/** Upper bound only, so one paste cannot bloat the row. Remarks are otherwise free text. */
export const DELIVERY_REMARKS_MAX = 2000;

/** Branch and SC delivery History show this audit action as "Remarks updated". */
export const DELIVERY_REMARKS_AUDIT_ACTION = "delivery.remarks_updated";
export const SC_DELIVERY_REMARKS_AUDIT_ACTION = "sc_delivery.remarks_updated";

/** Optional free text: blank clears the remarks (stored as null). */
export const deliveryRemarksSchema = z
  .string({ message: "Enter the remarks as text" })
  .max(DELIVERY_REMARKS_MAX, `Remarks can be at most ${DELIVERY_REMARKS_MAX} characters`)
  .transform((value) => value.trim() || null);
