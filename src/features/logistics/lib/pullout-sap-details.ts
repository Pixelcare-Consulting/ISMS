import {
  formatPulloutSapDoc,
  samePulloutRef,
  type PulloutSapDocument,
} from "@/features/logistics/lib/pullout-sap-document";

/**
 * Pull-out details copied onto the IT/Return rows SAP users made for a pull-out, so SAP shows
 * why each unit came back. Written by Check SAP, one row per serial. ISMS owns these values:
 * each check overwrites what the row holds, and only rows that differ are written. Pure: no
 * SAP, no database.
 */

/** Row UDFs (Marketing Documents → Rows, incl. WTR1/RDN1). Alphanumeric 254 each in SAP. */
export const PULLOUT_DETAIL_UDF = {
  problemDescription: "U_ISMS_PO_Problem",
  reason: "U_ISMS_PO_Reason",
  classification: "U_ISMS_PO_Class",
  packingCondition: "U_ISMS_PO_Packing",
  accessoryCompleteness: "U_ISMS_PO_AccComp",
  remarks: "U_ISMS_PO_Remarks",
} as const;

export type PulloutDetailUdf =
  (typeof PULLOUT_DETAIL_UDF)[keyof typeof PULLOUT_DETAIL_UDF];
export type PulloutDetailUdfValues = Record<PulloutDetailUdf, string>;

export const PULLOUT_DETAIL_UDF_NAMES: readonly PulloutDetailUdf[] =
  Object.values(PULLOUT_DETAIL_UDF);

/** SAP's alphanumeric UDF limit. */
const UDF_MAX_LENGTH = 254;

/** One unit's saved details, as `pulloutLineChecklistView` returns them. */
export interface PulloutLineDetails {
  reasonName: string | null;
  remarks: string | null;
  problemDescriptionNames: readonly string[];
  classificationNames: readonly string[];
  unitPackingConditionNames: readonly string[];
  accessoryCompletenessNames: readonly string[];
}

function udfText(value: string | null | undefined): string {
  return (value ?? "").trim().slice(0, UDF_MAX_LENGTH);
}

function joined(names: readonly string[]): string {
  return udfText(names.join(", "));
}

export function pulloutDetailUdfValues(
  details: PulloutLineDetails,
): PulloutDetailUdfValues {
  return {
    [PULLOUT_DETAIL_UDF.problemDescription]: joined(
      details.problemDescriptionNames,
    ),
    [PULLOUT_DETAIL_UDF.reason]: udfText(details.reasonName),
    [PULLOUT_DETAIL_UDF.classification]: joined(details.classificationNames),
    [PULLOUT_DETAIL_UDF.packingCondition]: joined(
      details.unitPackingConditionNames,
    ),
    [PULLOUT_DETAIL_UDF.accessoryCompleteness]: joined(
      details.accessoryCompletenessNames,
    ),
    [PULLOUT_DETAIL_UDF.remarks]: udfText(details.remarks),
  } as PulloutDetailUdfValues;
}

function sameValues(
  a: PulloutDetailUdfValues,
  b: Partial<Record<string, string>>,
): boolean {
  return PULLOUT_DETAIL_UDF_NAMES.every((udf) => a[udf] === (b[udf] ?? ""));
}

export interface PulloutDetailWrite {
  doc: PulloutSapDocument;
  lines: { lineNum: number; values: PulloutDetailUdfValues }[];
}

export interface PulloutDetailWritePlan {
  writes: PulloutDetailWrite[];
  /** Rows ISMS could not fill, for the Check SAP notes. */
  notes: string[];
}

/**
 * Rows to write: open (not cancelled) documents, rows carrying this pull-out number whose
 * serials are on the pull-out. A row with several serials is written only when they all
 * have the same details, since a row UDF holds one value.
 */
export function planPulloutDetailWrites(input: {
  pulloutNo: string;
  documents: readonly PulloutSapDocument[];
  /** Keyed by serial number, trimmed and upper-cased. */
  valuesBySerialNo: ReadonlyMap<string, PulloutDetailUdfValues>;
}): PulloutDetailWritePlan {
  const writes: PulloutDetailWrite[] = [];
  const notes: string[] = [];

  for (const doc of input.documents) {
    if (doc.cancelled) continue;
    const lines: PulloutDetailWrite["lines"] = [];
    for (const line of doc.lines) {
      if (
        line.lineNum == null ||
        !samePulloutRef(line.pulloutRef, input.pulloutNo)
      )
        continue;
      const rowValues = line.serialNos.flatMap((serialNo) => {
        const values = input.valuesBySerialNo.get(
          serialNo.trim().toUpperCase(),
        );
        return values ? [values] : [];
      });
      if (rowValues.length === 0) continue;
      const [values] = rowValues;
      if (rowValues.some((other) => !sameValues(values, other))) {
        notes.push(
          `${formatPulloutSapDoc(doc.type, doc.docNum)} row ${line.lineNum + 1} has ${rowValues.length} serials with different pull-out details, so they were not written to SAP. Put one serial per row.`,
        );
        continue;
      }
      if (!sameValues(values, line.udfs))
        lines.push({ lineNum: line.lineNum, values });
    }
    if (lines.length > 0) writes.push({ doc, lines });
  }
  return { writes, notes };
}
