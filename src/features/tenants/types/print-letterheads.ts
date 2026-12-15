import { z } from "zod";

/**
 * A company keeps two letterheads. Header 1 is the company logo plus `document_header`; Header 2
 * has its own lines and, optionally, its own logo. Company Settings picks one per printable.
 */
export const LETTERHEAD_VARIANTS = ["PRIMARY", "SECONDARY"] as const;
export type LetterheadVariant = (typeof LETTERHEAD_VARIANTS)[number];

export const LETTERHEAD_VARIANT_LABELS: Record<LetterheadVariant, string> = {
  PRIMARY: "Header 1",
  SECONDARY: "Header 2",
};

/** Every document that prints the letterhead. Add new printables here. */
export const PRINT_DOCUMENTS = [
  "PULLOUT_SLIP",
  "TRANSFER_SLIPS",
  "DELIVERY",
  "SC_DELIVERY",
  "ATR",
  "ODRF",
] as const;
export type PrintDocument = (typeof PRINT_DOCUMENTS)[number];

export const PRINT_DOCUMENT_LABELS: Record<PrintDocument, { label: string; hint: string }> = {
  PULLOUT_SLIP: { label: "Pull-out slip", hint: "Logistics → Pull-outs" },
  TRANSFER_SLIPS: { label: "Transfer release and delivery slips", hint: "Logistics → Transfers" },
  DELIVERY: { label: "Delivery", hint: "Logistics → Deliveries" },
  SC_DELIVERY: { label: "Service center delivery", hint: "Service Centers → Deliveries" },
  ATR: { label: "ATR (Authorization to Return)", hint: "Branch returns and replacements" },
  ODRF: { label: "ODRF (Order & Delivery Request Form)", hint: "Service returns and replacements" },
};

export const printDocumentSchema = z.enum(PRINT_DOCUMENTS);
export const letterheadVariantSchema = z.enum(LETTERHEAD_VARIANTS);

export type LetterheadAssignments = Record<PrintDocument, LetterheadVariant>;

/**
 * The stored JSON as a complete map. Unknown keys and bad values are dropped, and any printable
 * without a valid choice uses Header 1, so a new printable needs no data change.
 */
export function resolveLetterheadAssignments(raw: unknown): LetterheadAssignments {
  const stored = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  return Object.fromEntries(
    PRINT_DOCUMENTS.map((document) => {
      const parsed = letterheadVariantSchema.safeParse(stored[document]);
      return [document, parsed.success ? parsed.data : "PRIMARY"];
    }),
  ) as LetterheadAssignments;
}
