import { z } from "zod";

import type { Prisma } from "../../../platform/database/client/client.js";
import type { InvoiceDocumentLine } from "../domain/entities/invoice-document.types.js";
import { INVOICE_UNIT_CODES } from "../../invoice/domain/value-objects/invoice-unit.js";

/**
 * **La colonne `lines` au format v2** (`le-bloc-invoicing.md`, § 5),
 * écrite et relue champ à champ, comme les autres colonnes (`invoice-json.ts`) :
 * un champ ajouté au domaine n'entre pas dans une pièce sans qu'on l'ait décidé.
 *
 * Le schéma est **strict** : une clé inconnue rend la pièce illisible plutôt
 * qu'ignorée — un corps v2 qui porterait un champ de plus n'est plus le
 * format que la fixture fige.
 */

/** Le `body_version` des pièces au corps générique. */
export const INVOICE_BODY_VERSION_V2 = 2;

/** Une ligne v2, stricte ; le corps v3 l'étend. */
export const invoiceDocumentLineSchema = z
  .object({
    label: z.string(),
    itemReference: z.string().optional(),
    unitCode: z.enum(INVOICE_UNIT_CODES),
    quantityThousandths: z.number().int(),
    unitPriceMillicents: z.number().int(),
    vatRate: z.number(),
    amountCents: z.number().int(),
    grossUnitPriceMillicents: z.number().int().optional(),
    allowanceReasons: z.array(z.string()).optional(),
    note: z.string().optional(),
    group: z.string().optional(),
    printedGroupMention: z.string().optional(),
    roundingCents: z.number().int().optional(),
  })
  .strict();

export const invoiceDocumentLinesSchema = z.array(invoiceDocumentLineSchema);

/** Lignes v2 → colonne ; une clé absente n'est pas écrite. */
export function invoiceDocumentLinesJson(
  lines: readonly InvoiceDocumentLine[],
): Prisma.InputJsonValue {
  return lines.map(invoiceDocumentLineJson);
}

/** Une ligne v2 → objet de la colonne ; le corps v3 la reprend telle quelle. */
export function invoiceDocumentLineJson(line: InvoiceDocumentLine): Prisma.InputJsonObject {
  return {
    label: line.label,
    ...(line.itemReference === undefined ? {} : { itemReference: line.itemReference }),
    unitCode: line.unitCode,
    quantityThousandths: line.quantityThousandths,
    unitPriceMillicents: line.unitPriceMillicents,
    vatRate: line.vatRate,
    amountCents: line.amountCents,
    ...(line.grossUnitPriceMillicents === undefined
      ? {}
      : { grossUnitPriceMillicents: line.grossUnitPriceMillicents }),
    ...(line.allowanceReasons === undefined
      ? {}
      : { allowanceReasons: [...line.allowanceReasons] }),
    ...(line.note === undefined ? {} : { note: line.note }),
    ...(line.group === undefined ? {} : { group: line.group }),
    ...(line.printedGroupMention === undefined
      ? {}
      : { printedGroupMention: line.printedGroupMention }),
    ...(line.roundingCents === undefined ? {} : { roundingCents: line.roundingCents }),
  };
}

/** Colonne → lignes v2 ; `null` si elle sort du schéma. */
export function invoiceDocumentLinesOf(column: unknown): InvoiceDocumentLine[] | null {
  const parsed = invoiceDocumentLinesSchema.safeParse(column);
  if (!parsed.success) {
    return null;
  }
  return parsed.data.map(documentLineOf);
}

/** Une ligne lue → ligne v2 : une clé facultative absente n'est pas posée à `undefined`. */
export function documentLineOf({
  itemReference,
  grossUnitPriceMillicents,
  allowanceReasons,
  note,
  group,
  printedGroupMention,
  roundingCents,
  ...line
}: z.infer<typeof invoiceDocumentLineSchema>): InvoiceDocumentLine {
  return {
    ...line,
    ...(itemReference === undefined ? {} : { itemReference }),
    ...(grossUnitPriceMillicents === undefined ? {} : { grossUnitPriceMillicents }),
    ...(allowanceReasons === undefined ? {} : { allowanceReasons }),
    ...(note === undefined ? {} : { note }),
    ...(group === undefined ? {} : { group }),
    ...(printedGroupMention === undefined ? {} : { printedGroupMention }),
    ...(roundingCents === undefined ? {} : { roundingCents }),
  };
}
