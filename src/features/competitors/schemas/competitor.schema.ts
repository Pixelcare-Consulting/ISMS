import { z } from "zod";

export const MAX_OBSERVATION_QUANTITY = 1_000_000;

/** Observations one Market Survey request may hold. */
export const MAX_OBSERVATIONS_PER_REQUEST = 50;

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

/** Units seen: a whole number of 1 or more. Accepts the form's text value. */
const requiredQuantity = z
  .union([z.string(), z.number(), z.null(), z.undefined()])
  .transform((value, ctx): number => {
    if (value == null || (typeof value === "string" && value.trim() === "")) {
      ctx.addIssue({ code: "custom", message: "Quantity is required" });
      return z.NEVER;
    }
    const amount = typeof value === "number" ? value : Number(value.trim());
    if (!Number.isInteger(amount)) {
      ctx.addIssue({ code: "custom", message: "Quantity must be a whole number" });
      return z.NEVER;
    }
    if (amount < 1) {
      ctx.addIssue({ code: "custom", message: "Quantity must be at least 1" });
      return z.NEVER;
    }
    if (amount > MAX_OBSERVATION_QUANTITY) {
      ctx.addIssue({
        code: "custom",
        message: `Quantity must be ${MAX_OBSERVATION_QUANTITY} or fewer`,
      });
      return z.NEVER;
    }
    return amount;
  });

const optionalNotes = z
  .string()
  .trim()
  .max(2000)
  .optional()
  .nullable()
  .transform((v) => (v && v.length > 0 ? v : null));

export const competitorListFilterSchema = z.object({
  branchId: optionalId,
  competitorBrandId: optionalId,
  competitorName: z.string().trim().max(120).optional().nullable(),
  from: z.string().datetime({ offset: true }).optional().nullable().or(z.literal("")),
  to: z.string().datetime({ offset: true }).optional().nullable().or(z.literal("")),
});

/** What changes from one observation to the next inside a request: one brand line. */
export const competitorObservationItemSchema = z.object({
  competitorBrandId: z.string().trim().min(1, "Brand is required"),
  modelName: requiredUppercase("Model", 255),
  category: requiredUppercase("Category", 120),
  quantity: requiredQuantity,
  price: requiredPrice,
  promotion: optionalPromotion,
});

/** Shared by every observation in a request. */
const observationHeaderShape = {
  competitorId: z.string().trim().min(1, "Competitor is required"),
  branchId: z.string().trim().min(1, "Branch is required"),
  notes: optionalNotes,
  observedAt: z.coerce.date(),
};

/** One observation (one brand line). Used when editing a saved observation. */
export const createCompetitorObservationSchema = z.object({
  ...observationHeaderShape,
  ...competitorObservationItemSchema.shape,
});

/**
 * One Market Survey request: competitor, branch and date once, then one or more brand lines.
 * Each line is saved as its own observation, so reports keep one observation per row.
 */
export const createCompetitorObservationRequestSchema = z.object({
  ...observationHeaderShape,
  items: z
    .array(competitorObservationItemSchema)
    .min(1, "Add at least one observation")
    .max(
      MAX_OBSERVATIONS_PER_REQUEST,
      `A request can hold up to ${MAX_OBSERVATIONS_PER_REQUEST} observations`,
    ),
});

export const updateCompetitorObservationSchema = createCompetitorObservationSchema.extend({
  id: z.string().min(1),
});

export type CompetitorObservationItemInput = z.infer<typeof competitorObservationItemSchema>;
export type CreateCompetitorObservationInput = z.infer<typeof createCompetitorObservationSchema>;
export type CreateCompetitorObservationRequestInput = z.infer<
  typeof createCompetitorObservationRequestSchema
>;
export type UpdateCompetitorObservationInput = z.infer<typeof updateCompetitorObservationSchema>;
export type CompetitorListFilterInput = z.infer<typeof competitorListFilterSchema>;
