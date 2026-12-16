import { z } from "zod";

import { RETURN_VERDICTS } from "../domain/entities/customer-return.js";

/** Forme du corps ; les quantités se jugent contre la ligne vendue. */

const LINES_MAX = 200;
const REFERENCE_MAX = 200;

export const customerReturnSchema = z.strictObject({
  orderLineRef: z.string().min(1).max(REFERENCE_MAX),
  warehouseId: z.string().min(1),
  binId: z.string().min(1).nullable().default(null),
  pieces: z
    .array(
      z.strictObject({
        sku: z.string().min(1),
        verdict: z.enum(RETURN_VERDICTS),
        quantity: z.number(),
      }),
    )
    .max(LINES_MAX),
});
export type CustomerReturnBody = z.infer<typeof customerReturnSchema>;

export const customerReturnsQuerySchema = z.strictObject({
  orderLineRef: z.string().min(1).max(REFERENCE_MAX).optional(),
});
export type CustomerReturnsQuery = z.infer<typeof customerReturnsQuerySchema>;
