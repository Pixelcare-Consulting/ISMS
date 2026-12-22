import type {
  MonthlySirRequestStatus,
  StockCountSessionStatus,
  StockVarianceStatus,
} from "@prisma/client";

import { recountHistoryText } from "@/features/stock-audit/lib/recount-result";

/** Person attached to a session, count line, or variance. */
export type StockCountActorDto = {
  name: string | null;
  email: string;
};

/** Linked Monthly SIR request, when this session was opened from one. */
export type StockCountLinkedRequestDto = {
  id: string;
  status: MonthlySirRequestStatus;
  purpose: string;
  createdAt: string;
  uploadedAt: string | null;
};

/** Plain props for the stock-count detail client panel (RSC-safe). */
export type StockCountSessionDetailDto = {
  id: string;
  sessionNo: string;
  status: StockCountSessionStatus;
  createdAt: string;
  closedAt: string | null;
  createdBy: StockCountActorDto;
  branch: { id: string; name: string; sapCode: string };
  lines: {
    id: string;
    status: string;
    expectedInCount: boolean;
    countedAt: string | null;
    countedStatusCode: string | null;
    notes: string | null;
    recounted: boolean;
    /** Remark and system status before the first recount. Blank when none were kept. */
    recountHistory: string;
    serialNumber: { serialNo: string };
    model: { skuCode: string; name: string; brand: { name: string } | null };
    countedBy: StockCountActorDto | null;
  }[];
  variances: {
    id: string;
    varianceType: string;
    status: StockVarianceStatus;
    description: string | null;
    createdAt: string;
    investigatedAt: string | null;
    investigationNotes: string | null;
    adjustmentRequestedAt: string | null;
    sapDocRef: string | null;
    investigatedBy: StockCountActorDto | null;
    line: {
      id: string;
      status: string;
      expectedInCount: boolean;
      countedStatusCode: string | null;
      serialNumber: { serialNo: string };
      model: { skuCode: string; name: string };
    } | null;
  }[];
  monthlySirRequest: StockCountLinkedRequestDto | null;
};

type SessionDetailSource = {
  recountedSerialNos: string[];
  id: string;
  sessionNo: string;
  status: StockCountSessionStatus;
  createdAt: Date;
  closedAt: Date | null;
  createdBy: StockCountActorDto;
  branch: { id: string; name: string; sapCode: string };
  lines: {
    id: string;
    status: string;
    expectedInCount: boolean;
    countedAt: Date | null;
    countedStatusCode: string | null;
    notes: string | null;
    recountedFromRemark: string | null;
    recountedFromStatus: string | null;
    serialNumber: { serialNo: string };
    model: {
      skuCode: string;
      name: string;
      brand: { name: string } | null;
    };
    countedBy: StockCountActorDto | null;
  }[];
  variances: {
    id: string;
    varianceType: string;
    status: StockVarianceStatus;
    description: string | null;
    createdAt: Date;
    investigatedAt: Date | null;
    investigationNotes: string | null;
    adjustmentRequestedAt: Date | null;
    sapDocRef: string | null;
    investigatedBy: StockCountActorDto | null;
    line: {
      id: string;
      status: string;
      expectedInCount: boolean;
      countedStatusCode: string | null;
      serialNumber: { serialNo: string };
      model: { skuCode: string; name: string };
    } | null;
  }[];
  monthlySirRequest: {
    id: string;
    status: MonthlySirRequestStatus;
    purpose: string;
    createdAt: Date;
    uploadedAt: Date | null;
  } | null;
};

function toIso(value: Date): string {
  return value.toISOString();
}

function toIsoOrNull(value: Date | null): string | null {
  return value ? value.toISOString() : null;
}

function toActor(actor: StockCountActorDto | null): StockCountActorDto | null {
  if (!actor) return null;
  return { name: actor.name, email: actor.email };
}

/** True when an in-progress count has no expected STK lines yet (safe to backfill). */
export function shouldRefreshExpectedLines(session: {
  status: string;
  lines: { expectedInCount: boolean }[];
}): boolean {
  if (session.status !== "in_progress") return false;
  return !session.lines.some((line) => line.expectedInCount);
}

export function toStockCountSessionDetailDto(
  session: SessionDetailSource,
): StockCountSessionDetailDto {
  return {
    id: session.id,
    sessionNo: session.sessionNo,
    status: session.status,
    createdAt: toIso(session.createdAt),
    closedAt: toIsoOrNull(session.closedAt),
    createdBy: {
      name: session.createdBy.name,
      email: session.createdBy.email,
    },
    branch: {
      id: session.branch.id,
      name: session.branch.name,
      sapCode: session.branch.sapCode,
    },
    lines: session.lines.map((line) => ({
      id: line.id,
      status: line.status,
      expectedInCount: line.expectedInCount,
      countedAt: toIsoOrNull(line.countedAt),
      countedStatusCode: line.countedStatusCode,
      notes: line.notes,
      recounted: session.recountedSerialNos.includes(line.serialNumber.serialNo),
      recountHistory: recountHistoryText({
        fromRemark: line.recountedFromRemark,
        fromStatus: line.recountedFromStatus,
      }),
      serialNumber: { serialNo: line.serialNumber.serialNo },
      model: {
        skuCode: line.model.skuCode,
        name: line.model.name,
        brand: line.model.brand ? { name: line.model.brand.name } : null,
      },
      countedBy: toActor(line.countedBy),
    })),
    variances: session.variances.map((variance) => ({
      id: variance.id,
      varianceType: variance.varianceType,
      status: variance.status,
      description: variance.description,
      createdAt: toIso(variance.createdAt),
      investigatedAt: toIsoOrNull(variance.investigatedAt),
      investigationNotes: variance.investigationNotes,
      adjustmentRequestedAt: toIsoOrNull(variance.adjustmentRequestedAt),
      sapDocRef: variance.sapDocRef,
      investigatedBy: toActor(variance.investigatedBy),
      line: variance.line
        ? {
            id: variance.line.id,
            status: variance.line.status,
            expectedInCount: variance.line.expectedInCount,
            countedStatusCode: variance.line.countedStatusCode,
            serialNumber: {
              serialNo: variance.line.serialNumber.serialNo,
            },
            model: {
              skuCode: variance.line.model.skuCode,
              name: variance.line.model.name,
            },
          }
        : null,
    })),
    monthlySirRequest: session.monthlySirRequest
      ? {
          id: session.monthlySirRequest.id,
          status: session.monthlySirRequest.status,
          purpose: session.monthlySirRequest.purpose,
          createdAt: toIso(session.monthlySirRequest.createdAt),
          uploadedAt: toIsoOrNull(session.monthlySirRequest.uploadedAt),
        }
      : null,
  };
}
