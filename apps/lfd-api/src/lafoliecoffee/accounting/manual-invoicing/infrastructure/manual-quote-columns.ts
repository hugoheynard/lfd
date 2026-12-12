import { manualQuotePayloadSchema } from "@lfd/backoffice-contracts";
import { z } from "zod";

import { INVOICE_UNIT_CODES } from "../../../../invoicing/channels/body/index.js";
import { CorruptedRecordError } from "../../../../platform/database/json-columns.js";
import type { ManualQuoteEntry } from "../domain/entities/manual-quote.js";
import type {
  ManualDocumentLine,
  ManualInvoiceBody,
} from "../domain/services/manual-invoice-input.js";

/**
 * **Les colonnes JSON d'un devis** (`manual_quote.entry`, `manual_quote.amounts`),
 * relues sous contrôle : une ligne corrompue se refuse nommée plutôt que de
 * passer à une facture. `amounts` est le calcul figé — la demande que la
 * facture recopiera — tel que `calculateManualInvoice` l'a rendu.
 */

const entrySchema = manualQuotePayloadSchema.pick({
  entries: true,
  documentDiscount: true,
  deliveryCents: true,
  fees: true,
});

const int = () => z.number().int();

const lineSchema = z.object({
  label: z.string(),
  itemReference: z.string().optional(),
  unitCode: z.enum(INVOICE_UNIT_CODES),
  quantityThousandths: int(),
  unitPriceMillicents: int(),
  vatRate: z.number(),
  amountCents: int(),
  grossUnitPriceMillicents: int().optional(),
  allowanceReasons: z.array(z.string()).optional(),
  note: z.string().optional(),
  group: z.string().optional(),
  printedGroupMention: z.string().optional(),
  heading: z.string().optional(),
  lineAllowance: z.object({ amountCents: int(), reason: z.string() }).optional(),
});

const partSchema = z.object({ key: z.string(), label: z.string().optional(), amountCents: int() });

const amountsSchema = z.object({
  lines: z.array(lineSchema),
  allowanceChargeReasons: z.array(
    z.object({ isCharge: z.boolean(), key: z.string(), reason: z.string() }),
  ),
  vat: z.object({
    categories: z.array(
      z.object({
        rate: z.number(),
        goodsHtCents: int(),
        allowances: z.array(partSchema),
        charges: z.array(partSchema),
        taxableBaseCents: int(),
        vatCents: int(),
      }),
    ),
    goodsHtCents: int(),
    allowancesCents: int(),
    chargesCents: int(),
    taxableBaseCents: int(),
    vatCents: int(),
    totalCents: int(),
  }),
});

/** @throws {CorruptedRecordError} */
export function quoteEntryOf(value: unknown): ManualQuoteEntry {
  const parsed = entrySchema.safeParse(value);
  if (!parsed.success) {
    throw new CorruptedRecordError("manual_quote.entry");
  }
  return parsed.data;
}

/** @throws {CorruptedRecordError} */
export function quoteAmountsOf(value: unknown): ManualInvoiceBody {
  const parsed = amountsSchema.safeParse(value);
  if (!parsed.success) {
    throw new CorruptedRecordError("manual_quote.amounts");
  }
  return { ...parsed.data, lines: parsed.data.lines.map(lineOf) };
}

/** Une ligne relue, ses champs absents laissés absents (`exactOptionalPropertyTypes`). */
function lineOf(line: z.infer<typeof lineSchema>): ManualDocumentLine {
  const { itemReference, grossUnitPriceMillicents, allowanceReasons, note, group } = line;
  const { printedGroupMention, heading, lineAllowance } = line;
  return {
    label: line.label,
    unitCode: line.unitCode,
    quantityThousandths: line.quantityThousandths,
    unitPriceMillicents: line.unitPriceMillicents,
    vatRate: line.vatRate,
    amountCents: line.amountCents,
    ...(itemReference === undefined ? {} : { itemReference }),
    ...(grossUnitPriceMillicents === undefined ? {} : { grossUnitPriceMillicents }),
    ...(allowanceReasons === undefined ? {} : { allowanceReasons }),
    ...(note === undefined ? {} : { note }),
    ...(group === undefined ? {} : { group }),
    ...(printedGroupMention === undefined ? {} : { printedGroupMention }),
    ...(heading === undefined ? {} : { heading }),
    ...(lineAllowance === undefined ? {} : { lineAllowance }),
  };
}
