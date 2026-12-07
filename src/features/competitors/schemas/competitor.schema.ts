import { z } from "zod";

const optionalId = z
  .string()
  .trim()
  .optional()
  .nullable()
  .transform((v) => (v && v.length > 0 ? v : null));

const optionalPromotion = z
  .string()
  .trim()
  .max(255)
  .optional()
  .nullable()
  .transform((v) => (v && v.length > 0 ? v : null));

function requiredUppercase(label: string, max: number) {
  return z
    .string()
    .trim()
    .min(1, `${label} is required`)
    .max(max, `${label} must be ${max} characters or fewer`)
    .transform((value) => value.toUpperCase());
}

const requiredPrice = z
  .union([z.string(), z.number(), z.null(), z.undefined()])
  .transform((value, ctx): number => {
    if (value == null || value === "") {
      ctx.addIssue({ code: "custom", message: "Price is required" });
      return z.NEVER;
    }
    const amount = typeof value === "number" ? value : Number(value);
    if (!Number.isFinite(amount)) {
      ctx.addIssue({ code: "custom", message: "Price is required" });
      return z.NEVER;
    }
    if (amount < 0) {
      ctx.addIssue({ code: "custom", message: "Price must be zero or greater" });
      return z.NEVER;
    }
    return amount;
  });

export const competitorListFilterSchema = z.object({
  branchId: optionalId,
  competitorBrandId: optionalId,
  competitorName: z.string().trim().max(120).optional().nullable(),
  from: z.string().datetime({ offset: true }).optional().nullable().or(z.literal("")),
  to: z.string().datetime({ offset: true }).optional().nullable().or(z.literal("")),
});

export const createCompetitorObservationSchema = z.object({
  competitorId: z.string().trim().min(1, "Competitor is required"),
  branchId: z.string().trim().min(1, "Branch is required"),
  competitorBrandId: z.string().trim().min(1, "Brand is required"),
  modelName: requiredUppercase("Model", 255),
  category: requiredUppercase("Category", 120),
  price: requiredPrice,
  promotion: optionalPromotion,
  notes: z
    .string()
    .trim()
    .max(2000)
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null)),
  observedAt: z.coerce.date(),
});

export const updateCompetitorObservationSchema = createCompetitorObservationSchema.extend({
  id: z.string().min(1),
});

export type CreateCompetitorObservationInput = z.infer<typeof createCompetitorObservationSchema>;
export type UpdateCompetitorObservationInput = z.infer<typeof updateCompetitorObservationSchema>;
export type CompetitorListFilterInput = z.infer<typeof competitorListFilterSchema>;
