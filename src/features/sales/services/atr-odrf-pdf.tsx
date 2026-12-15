import { renderToBuffer } from "@react-pdf/renderer";

import {
  AtrOdrfPdfDocument,
  type AtrOdrfForm,
  type AtrOdrfPdfData,
} from "@/features/sales/components/atr-odrf-pdf-document";
import { buildAtrOdrfPdfPath } from "@/features/sales/constants/process-return";
import { tenantService } from "@/features/tenants/services/tenant.service";
import { prisma } from "@/lib/database/client";
import { logger } from "@/lib/shared/logger";
import { getObjectStorage } from "@/lib/storage";
import type { PrintLetterhead } from "@/utils/print-document";

/** Same rule as the slips: the document still generates, without the header, if it cannot load. */
async function loadLetterhead(tenantId: string, form: AtrOdrfForm): Promise<PrintLetterhead | null> {
  try {
    return await tenantService.getPrintLetterhead(tenantId, form);
  } catch (error) {
    logger.error({ err: error, tenantId }, "Could not load the ATR/ODRF letterhead");
    return null;
  }
}

/**
 * Running number for the ATR / ODRF control no.: the request's place among the tenant's return
 * requests of the same kind (branch, or service center sale), counted by creation time.
 */
export async function atrOdrfSequence(input: {
  tenantId: string;
  createdAt: Date;
  source: "branch" | "service_center";
}): Promise<number> {
  const where = { tenantId: input.tenantId, createdAt: { lte: input.createdAt } };
  return input.source === "branch"
    ? prisma.branchReturnRequest.count({ where })
    : prisma.serviceCenterReturnRequest.count({ where });
}

export async function generateAndStoreAtrOdrfPdf(input: {
  tenantId: string;
  returnRequestId: string;
  data: AtrOdrfPdfData;
}): Promise<string> {
  const letterhead = await loadLetterhead(input.tenantId, input.data.form);
  const buffer = await renderToBuffer(
    <AtrOdrfPdfDocument {...input.data} letterhead={letterhead} />,
  );
  const path = buildAtrOdrfPdfPath({
    tenantId: input.tenantId,
    returnRequestId: input.returnRequestId,
  });
  const storage = await getObjectStorage();
  await storage.upload({
    path,
    body: Buffer.from(buffer),
    contentType: "application/pdf",
  });
  return path;
}
