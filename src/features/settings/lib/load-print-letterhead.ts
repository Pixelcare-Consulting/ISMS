import { getPrintLetterheadAction } from "@/features/settings/actions/company.actions";
import type { PrintDocument } from "@/features/tenants/types/print-letterheads";
import type { PrintLetterhead } from "@/utils/print-document";

/**
 * The header Company Settings picks for `document`. A slip still prints, without the header, when
 * the header cannot be loaded.
 */
export async function loadPrintLetterhead(document: PrintDocument): Promise<PrintLetterhead | null> {
  try {
    return await getPrintLetterheadAction(document);
  } catch (error) {
    console.error("Could not load the print letterhead", error);
    return null;
  }
}
