import {
  formatPulloutSapDoc,
  PULLOUT_SAP_DOC_ENTITY,
  PULLOUT_SAP_LINES_FIELD,
} from "@/features/logistics/lib/pullout-sap-document";
import {
  PULLOUT_DETAIL_UDF_NAMES,
  type PulloutDetailWrite,
} from "@/features/logistics/lib/pullout-sap-details";
import { sapErrorMessage } from "@/features/sap/services/sap-master-data";
import { sapServiceLayerClient } from "@/features/sap/services/sap-service-layer-client";
import type { SapServiceLayerCredentials } from "@/features/sap/types/sap-service-layer";
import { logger } from "@/lib/shared/logger";

/**
 * Writes pull-out details onto IT/Return rows (plan in `pullout-sap-details.ts`). One PATCH
 * per document with only the rows' LineNum and UDFs; Service Layer keeps rows a PATCH leaves
 * out. A failure is a note, never an error: the check itself already succeeded, and the next
 * check writes whatever is still different.
 */

const UDF_MISSING =
  "SAP's Service Layer does not know the pull-out detail fields yet (U_ISMS_PO_*), so the details were not written. Ask SAP support to add them as row UDFs and restart the Service Layer.";

function mentionsDetailUdf(rawBody: string): boolean {
  return PULLOUT_DETAIL_UDF_NAMES.some((udf) => rawBody.includes(udf));
}

export async function writePulloutDetailsToSap(
  creds: SapServiceLayerCredentials,
  writes: readonly PulloutDetailWrite[],
  context: { tenantId: string; pulloutId: string },
): Promise<{ writtenRows: number; notes: string[] }> {
  const notes: string[] = [];
  let writtenRows = 0;

  for (const { doc, lines } of writes) {
    const label = formatPulloutSapDoc(doc.type, doc.docNum);
    const entity = PULLOUT_SAP_DOC_ENTITY[doc.type];
    let failure: string;
    try {
      const response = await sapServiceLayerClient.request({
        creds,
        method: "PATCH",
        path: `/${entity}(${doc.docEntry})`,
        body: {
          [PULLOUT_SAP_LINES_FIELD[doc.type]]: lines.map(
            ({ lineNum, values }) => ({ LineNum: lineNum, ...values }),
          ),
        },
      });
      if (response.statusCode >= 200 && response.statusCode < 300) {
        writtenRows += lines.length;
        continue;
      }
      if (response.statusCode === 400 && mentionsDetailUdf(response.rawBody)) {
        // Every other document would fail the same way.
        notes.push(UDF_MISSING);
        break;
      }
      failure = sapErrorMessage(response.statusCode, response.rawBody, entity);
    } catch (error) {
      failure = error instanceof Error ? error.message : "Unknown error";
    }
    logger.warn(
      {
        ...context,
        sapDocType: doc.type,
        sapDocEntry: doc.docEntry,
        lineNums: lines.map((l) => l.lineNum),
        err: failure,
      },
      "pullout sap check: details not written",
    );
    notes.push(`Pull-out details were not written to ${label}: ${failure}`);
  }
  return { writtenRows, notes };
}
