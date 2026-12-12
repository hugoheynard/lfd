import { z } from "zod";

import type { Prisma } from "../../../platform/database/client/client.js";
import type {
  InvoiceAllowanceChargeReason,
  InvoiceDeliveryPeriod,
  InvoiceDocumentLineV3,
} from "../domain/entities/invoice-document.types.js";
import {
  documentLineOf,
  invoiceDocumentLineJson,
  invoiceDocumentLineSchema,
} from "./invoice-document-json.js";

/**
 * **La colonne `lines` au format v3** (`plan-facture-libre.md`, § 2.9) : un
 * objet, et non plus un tableau — les lignes v3, les motifs des remises et
 * frais de document, qui sont du corps et non de la ventilation, et la date
 * ou la période de livraison (§ 2.6 quater) d'une facture, ou le motif d'un
 * avoir (§ 2.12 sexies). Écrite et
 * relue champ à champ, au schéma **strict** comme le v2 : une clé inconnue
 * rend la pièce illisible plutôt qu'ignorée.
 */

/** Le `body_version` des pièces émises sans bon. */
export const INVOICE_BODY_VERSION_V3 = 3;

const lineV3Schema = invoiceDocumentLineSchema
  .extend({
    heading: z.string().optional(),
    lineAllowance: z
      .object({ amountCents: z.number().int(), reason: z.string() })
      .strict()
      .optional(),
  })
  .strict();

export const invoiceDocumentBodyV3Schema = z
  .object({
    lines: z.array(lineV3Schema),
    allowanceChargeReasons: z.array(
      z.object({ isCharge: z.boolean(), key: z.string(), reason: z.string() }).strict(),
    ),
    deliveryPeriod: z.object({ start: z.iso.date(), end: z.iso.date() }).strict().optional(),
    creditReason: z.string().optional(),
  })
  .strict();

/** Le corps v3, tel que la pièce le fige. */
export interface InvoiceDocumentBodyV3 {
  readonly lines: readonly InvoiceDocumentLineV3[];
  readonly allowanceChargeReasons: readonly InvoiceAllowanceChargeReason[];
  /** Sur une facture ; absente sur un avoir. */
  readonly deliveryPeriod?: InvoiceDeliveryPeriod;
  /** Sur un avoir ; absent sur une facture. */
  readonly creditReason?: string;
}

/** Corps v3 → colonne ; une clé absente n'est pas écrite. */
export function invoiceDocumentBodyV3Json(body: InvoiceDocumentBodyV3): Prisma.InputJsonValue {
  return {
    lines: body.lines.map((line) => ({
      ...invoiceDocumentLineJson(line),
      ...(line.heading === undefined ? {} : { heading: line.heading }),
      ...(line.lineAllowance === undefined
        ? {}
        : {
            lineAllowance: {
              amountCents: line.lineAllowance.amountCents,
              reason: line.lineAllowance.reason,
            },
          }),
    })),
    allowanceChargeReasons: body.allowanceChargeReasons.map(({ isCharge, key, reason }) => ({
      isCharge,
      key,
      reason,
    })),
    ...(body.deliveryPeriod === undefined
      ? {}
      : { deliveryPeriod: { start: body.deliveryPeriod.start, end: body.deliveryPeriod.end } }),
    ...(body.creditReason === undefined ? {} : { creditReason: body.creditReason }),
  };
}

/** Colonne → corps v3 ; `null` s'il sort du schéma. */
export function invoiceDocumentBodyV3Of(column: unknown): InvoiceDocumentBodyV3 | null {
  const parsed = invoiceDocumentBodyV3Schema.safeParse(column);
  if (!parsed.success) {
    return null;
  }
  return {
    lines: parsed.data.lines.map(({ heading, lineAllowance, ...line }) => ({
      ...documentLineOf(line),
      ...(heading === undefined ? {} : { heading }),
      ...(lineAllowance === undefined ? {} : { lineAllowance }),
    })),
    allowanceChargeReasons: parsed.data.allowanceChargeReasons,
    ...(parsed.data.deliveryPeriod === undefined
      ? {}
      : { deliveryPeriod: parsed.data.deliveryPeriod }),
    ...(parsed.data.creditReason === undefined ? {} : { creditReason: parsed.data.creditReason }),
  };
}
