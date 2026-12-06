import { z } from "zod";
import { PRICE_RE, isIsoDate, reasonProblem } from "../../shared/utils/validation";

export const loginSchema = z.object({
  username: z.string().trim().min(1).max(64),
  password: z.string().min(1).max(200),
});

export const submissionSchema = z.object({
  matnr: z.string().trim().regex(/^\d{1,18}$/, "Choose an item."),
  price: z
    .string()
    .trim()
    .regex(PRICE_RE, "Enter the price as a number with up to 6 decimals, for example 1.8250.")
    .refine((v) => Number(v) > 0, "The price must be more than zero."),
  currency: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/, "Choose a currency."),
  per: z.coerce.number().int().refine((v) => [1, 100, 1000].includes(v), "Price per must be 1, 100 or 1000 units."),
  effectiveDate: z.string().trim().refine(isIsoDate, "Enter a valid date."),
  reason: z.string().superRefine((v, ctx) => {
    const problem = reasonProblem(v);
    if (problem) ctx.addIssue({ code: "custom", message: problem });
  }),
  idempotencyKey: z.string().trim().min(8).max(80).regex(/^[A-Za-z0-9_-]+$/),
});

export type SubmissionInput = z.infer<typeof submissionSchema>;

export const decisionSchema = z
  .object({
    decision: z.enum(["approved", "rejected"]),
    note: z.string().trim().max(500).default(""),
    reasonChecked: z.literal(true, { message: "Tick the box to confirm you checked the supplier's reason." }),
  })
  .superRefine((v, ctx) => {
    if (v.decision === "rejected" && v.note.length < 10) {
      ctx.addIssue({ code: "custom", path: ["note"], message: "Say why you are rejecting it (at least 10 characters)." });
    }
  });

export const userCreateSchema = z
  .object({
    username: z.string().trim().toLowerCase().regex(/^[a-z0-9._-]{3,32}$/, "Use 3 to 32 letters, digits, dots, dashes or underscores."),
    displayName: z.string().trim().min(2).max(80),
    role: z.enum(["supplier", "item_manager", "procurement", "admin"]),
    lifnr: z.string().trim().max(20).optional(),
    contactEmail: z.string().trim().email().max(120).optional().or(z.literal("")),
  })
  .superRefine((v, ctx) => {
    if (v.role === "supplier" && !v.lifnr) ctx.addIssue({ code: "custom", path: ["lifnr"], message: "Choose the supplier this account belongs to." });
    if (v.role !== "supplier" && v.lifnr) ctx.addIssue({ code: "custom", path: ["lifnr"], message: "Only supplier accounts belong to a supplier." });
  });

export const passwordChangeSchema = z.object({
  current: z.string().min(1).max(200),
  next: z.string().min(12, "Use at least 12 characters.").max(72, "Use at most 72 characters."),
});

export const supplierCreateSchema = z.object({
  name: z.string().trim().min(2).max(120),
  country: z.string().trim().max(2).optional(),
  currency: z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/).optional(),
});

export const itemLinkSchema = z.object({
  matnr: z.string().trim().regex(/^\d{1,18}$/, "Item numbers are digits only."),
  lifnr: z.string().trim().min(1).max(20),
  description: z.string().trim().min(2).max(120).optional(),
});

export const recostQuerySchema = z.object({
  product: z.string().trim().regex(/^\d{1,18}$/),
  date: z.string().trim().refine(isIsoDate, "Enter a valid date."),
  includePending: z.enum(["0", "1"]).default("0"),
});

export const idParam = z.coerce.number().int().positive();
