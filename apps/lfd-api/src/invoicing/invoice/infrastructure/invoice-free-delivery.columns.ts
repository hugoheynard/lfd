import { z } from "zod";

import { Prisma } from "../../../platform/database/client/client.js";
import type { InvoiceFreeDelivery } from "../domain/entities/invoice.types.js";

const labelSchema = z.object({ fr: z.string(), en: z.string(), it: z.string() });

/**
 * La forme figée de la livraison offerte d'une pièce citée
 * (`invoice_reference.free_delivery`).
 */
export const invoiceFreeDeliveryColumnSchema = z.object({
  waivedCents: z.number().int(),
  waivedTtcCents: z.number().int().nullable(),
  label: labelSchema.optional(),
});

/** Bon → colonne : `NULL` sans livraison offerte. */
export function invoiceFreeDeliveryColumn(
  freeDelivery: InvoiceFreeDelivery | undefined,
): Prisma.InputJsonValue | typeof Prisma.DbNull {
  if (freeDelivery === undefined) {
    return Prisma.DbNull;
  }
  const { waivedCents, waivedTtcCents, label } = freeDelivery;
  return {
    waivedCents,
    waivedTtcCents,
    ...(label === undefined ? {} : { label: { fr: label.fr, en: label.en, it: label.it } }),
  };
}

/** La colonne relue (déjà validée) → la mention du bon. */
export function invoiceFreeDeliveryOfColumn(
  column: z.infer<typeof invoiceFreeDeliveryColumnSchema>,
): InvoiceFreeDelivery {
  const { waivedCents, waivedTtcCents, label } = column;
  return { waivedCents, waivedTtcCents, ...(label === undefined ? {} : { label }) };
}
