import { defineEventHandler } from "h3";
import { z } from "zod";
import { getDb } from "../../db";
import { explain } from "../../services/ai";
import { recostProduct } from "../../services/recost";
import { requestId, requireCan } from "../../utils/auth";
import { isIsoDate } from "../../../shared/utils/validation";
import { body } from "../../utils/http";

const schema = z.object({
  product: z.string().trim().regex(/^\d{1,18}$/),
  date: z.string().trim().refine(isIsoDate, "Enter a valid date."),
  includePending: z.boolean().default(false),
  base: z.enum(["sap", "old"]).default("sap"),
});

export default defineEventHandler(async (event) => {
  const user = requireCan(event, "procurement.explain");
  const input = await body(event, schema);
  const db = getDb();
  const rc = recostProduct(db, input.product, input.date, { includePending: input.includePending });
  const answer = await explain(db, user, rc, input.base, requestId(event));
  return { answer };
});
