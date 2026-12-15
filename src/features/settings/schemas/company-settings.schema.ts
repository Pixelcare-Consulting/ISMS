import { z } from "zod";

import {
  DOCUMENT_HEADER_COMPANY_NAME_MAX_LENGTH,
  DOCUMENT_HEADER_MAX_LENGTH,
  DOCUMENT_HEADER_MAX_LINES,
  splitDocumentHeader,
} from "@/features/tenants/types/tenant-branding";
import {
  letterheadVariantSchema,
  printDocumentSchema,
} from "@/features/tenants/types/print-letterheads";

const companyLogoSchema = z
  .string()
  .max(200_000, "Image is too large")
  .refine(
    (value) =>
      value.startsWith("data:image/jpeg") ||
      value.startsWith("data:image/png") ||
      value.startsWith("data:image/webp"),
    "Invalid image format",
  );

export const companySettingsSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Company name must be at least 2 characters")
    .max(80, "Company name must be 80 characters or fewer"),
  tagline: z
    .string()
    .trim()
    .max(120, "Tagline must be 120 characters or fewer"),
  logo: companyLogoSchema.optional().nullable(),
});

const documentHeaderLinesSchema = z
  .string()
  .max(
    DOCUMENT_HEADER_MAX_LENGTH,
    `Header lines must be ${DOCUMENT_HEADER_MAX_LENGTH} characters or fewer`,
  )
  .refine(
    (value) => splitDocumentHeader(value).length <= DOCUMENT_HEADER_MAX_LINES,
    `Use at most ${DOCUMENT_HEADER_MAX_LINES} lines per header`,
  );

const documentHeaderCompanyNameSchema = z
  .string()
  .max(
    DOCUMENT_HEADER_COMPANY_NAME_MAX_LENGTH,
    `Header company name must be ${DOCUMENT_HEADER_COMPANY_NAME_MAX_LENGTH} characters or fewer`,
  );

export const printLetterheadsSchema = z.object({
  documentHeader: documentHeaderLinesSchema,
  documentHeaderCompanyName: documentHeaderCompanyNameSchema,
  secondDocumentHeader: documentHeaderLinesSchema,
  secondDocumentHeaderCompanyName: documentHeaderCompanyNameSchema,
  secondLetterheadLogo: companyLogoSchema.nullable(),
  assignments: z.record(printDocumentSchema, letterheadVariantSchema),
});

export type PrintLetterheadsInput = z.infer<typeof printLetterheadsSchema>;

export type CompanySettingsInput = z.infer<typeof companySettingsSchema>;

export const ISMS_TAGLINE_SUGGESTIONS = [
  "Secure your information assets",
  "Compliance made simple",
  "Built for ISO 27001 excellence",
  "Protect. Comply. Succeed.",
  "Your ISMS command center",
] as const;
