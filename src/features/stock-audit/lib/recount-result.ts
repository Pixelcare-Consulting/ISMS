import { pcountRemarkForUploadedRow } from "@/features/monthly-sir/constants/pcount-upload";
import { VARIANCE_TYPES, type VarianceType } from "@/features/stock-audit/constants/stock-count-workflow";
import { RESERVED_STATUS } from "@/features/stock-audit/lib/reserved-line";

/** What a recounted line becomes when counting is completed. */
export type RecountResult = {
  remark: string;
  /** Null when the counted status now agrees with the system. */
  variance: { type: VarianceType; description: string } | null;
};

/**
 * Compare a recounted unit's P-Count status with its system status now, not the one from
 * before the recount. `systemStatus` is null when the unit is no longer at the branch.
 * A reserved (RSV) unit is never a variance.
 */
export function recountResult(countedStatus: string, systemStatus: string | null): RecountResult {
  const counted = countedStatus.trim().toUpperCase();
  const system = systemStatus?.trim().toUpperCase() || null;
  const remark = pcountRemarkForUploadedRow({
    pcount: counted,
    atBranch: system !== null,
    systemStatus: system,
  });
  if (system === counted) return { remark, variance: null };
  if (system === RESERVED_STATUS) return { remark: RESERVED_STATUS, variance: null };
  if (!system) {
    return {
      remark,
      variance: {
        type: VARIANCE_TYPES.surplus,
        description: `Not in this branch's inventory; P-COUNT ${counted}`,
      },
    };
  }
  return {
    remark,
    variance: {
      type: VARIANCE_TYPES.status_mismatch,
      description: `System ${system}; P-COUNT ${counted}`,
    },
  };
}

/** Investigation notes as they read in REMARKS, on one line. Blank when there are none. */
export function investigationNotesText(notes: string | null | undefined): string {
  const text = notes?.replace(/\s+/g, " ").trim() ?? "";
  return text ? `notes: ${text}` : "";
}

/** Remark and system status from before the first recount. Blank when none were kept. */
export function recountHistoryText(input: {
  fromRemark?: string | null;
  fromStatus?: string | null;
  /** When given and different, the text shows the change (system STK to DU). */
  currentStatus?: string | null;
}): string {
  const remark = input.fromRemark?.trim() ?? "";
  const from = input.fromStatus?.trim() ?? "";
  const current = input.currentStatus?.trim() ?? "";
  const status = from
    ? current && current !== from
      ? `system ${from} to ${current}`
      : `system ${from}`
    : "";
  return [remark ? `was ${remark}` : "", status].filter(Boolean).join(", ");
}
