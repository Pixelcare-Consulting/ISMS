import { z } from "zod";

import { ORDER_SUMMARY_STATUS_GROUPS } from "@/features/reports/constants/order-summary";
import {
  PULLOUT_REPORT_CONDITIONS,
  PULLOUT_REPORT_SAP_STATUSES,
  PULLOUT_REPORT_STATUS_GROUPS,
} from "@/features/reports/constants/pullout-report";

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");

/**
 * One filter shape for every dataset so a report, a ready-made dashboard and
 * a custom dashboard can share a single filter bar. Each loader reads only
 * the fields it needs.
 */
export const datasetParamsSchema = z.object({
  from: isoDate.optional(),
  to: isoDate.optional(),
  /** Single-day datasets (daily stock). Defaults to today. */
  date: isoDate.optional(),
  sku: z.string().trim().max(120).optional(),
  /** Inventory status codes. Omitted → STK only; empty → all statuses. */
  statusCodes: z.array(z.string().min(1).max(32)).max(50).optional(),
  /** Optional single branch; must sit inside the caller's AOR. */
  branchId: z.string().min(1).max(64).optional(),
  /** Optional single dealer; narrows to its branches inside the caller's AOR. */
  dealerId: z.string().min(1).max(64).optional(),
  /** Order summary status groups. Omitted or empty → every non-draft status. */
  orderStatuses: z.array(z.enum(ORDER_SUMMARY_STATUS_GROUPS)).max(ORDER_SUMMARY_STATUS_GROUPS.length).optional(),
  /** Pull-out report status groups. Omitted or empty → every status but drafts. */
  pulloutStatuses: z.array(z.enum(PULLOUT_REPORT_STATUS_GROUPS)).max(PULLOUT_REPORT_STATUS_GROUPS.length).optional(),
  /** Pull-out report unit condition. Omitted or empty → both. */
  pulloutConditions: z.array(z.enum(PULLOUT_REPORT_CONDITIONS)).max(PULLOUT_REPORT_CONDITIONS.length).optional(),
  /** Pull-out reason code ids. Omitted or empty → every reason. */
  pulloutReasonIds: z.array(z.string().min(1).max(64)).max(50).optional(),
  /** Pull-out report: units Check SAP found, or not yet. Omitted → both. */
  pulloutSapStatus: z.enum(PULLOUT_REPORT_SAP_STATUSES).optional(),
});

export type DatasetParams = z.infer<typeof datasetParamsSchema>;
