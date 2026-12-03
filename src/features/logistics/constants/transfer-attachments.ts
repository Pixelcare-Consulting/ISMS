import { TRANSFER_WORKFLOW_CODE } from "@/features/logistics/constants/workflow-codes";

/** Files can be attached until the Team Lead decides, which covers the upload right after create. */
export const TRANSFER_ATTACHMENT_OPEN_CODES: readonly string[] = [
  TRANSFER_WORKFLOW_CODE.requested,
  TRANSFER_WORKFLOW_CODE.draft,
  TRANSFER_WORKFLOW_CODE.pending_tl,
];
