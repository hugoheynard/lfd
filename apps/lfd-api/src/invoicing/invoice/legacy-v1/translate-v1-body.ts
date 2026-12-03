import type { InvoiceVatBreakdown } from "@lfd/money";

import type {
  InvoiceDocument,
  InvoiceDocumentLine,
} from "../../documents/domain/entities/invoice-document.types.js";
import type {
  InvoiceLineInput,
  InvoiceStateV1,
  InvoiceStateV2,
} from "../domain/entities/invoice.types.js";
import { v1CeilingCentsOf, v1LineNote, v1PrintedMention } from "./v1-frozen-wording.js";

/**
 * **Le traducteur v1 → v2** (`plan-bloc-invoicing.md`, § 5.3) : pur, sans
 * perte pour le rendu. Seules les lignes changent de forme ; la tête et les
 * pièces citées (`invoice_reference`) sont les mêmes dans les deux formats.
 *
 * - `sku` devient `itemReference` ;
 * - la remise de promotion devient une remise de ligne générique : le prix
 *   brut, et les noms des promotions pour motifs ;
 * - le remplacement devient un groupe (le complément), sa mention imprimée
 *   et sa note BT-127, écrites avec les mots figés de `v1-frozen-wording.ts`
 *   et le montant lu dans la ventilation figée.
 *
 * Il sert au rendu d'une pièce v1 tant qu'il en existe, puis à leur
 * conversion (`conversion/`), puis il disparaît.
 */
export function translateV1Lines(
  lines: readonly InvoiceLineInput[],
  vat: Pick<InvoiceVatBreakdown, "categories">,
): InvoiceDocumentLine[] {
  return lines.map((line) => translateV1Line(line, vat));
}

function translateV1Line(
  line: InvoiceLineInput,
  vat: Pick<InvoiceVatBreakdown, "categories">,
): InvoiceDocumentLine {
  const { priceDiscount, substitution } = line;
  const ceilingCents =
    substitution === undefined ? 0 : v1CeilingCentsOf(vat, substitution.supplementReference);
  return {
    label: line.label,
    itemReference: line.sku,
    unitCode: line.unitCode,
    quantityThousandths: line.quantityThousandths,
    unitPriceMillicents: line.unitPriceMillicents,
    vatRate: line.vatRate,
    amountCents: line.amountCents,
    ...(priceDiscount === undefined
      ? {}
      : {
          grossUnitPriceMillicents: priceDiscount.grossUnitPriceMillicents,
          allowanceReasons: [...priceDiscount.labels],
        }),
    ...(substitution === undefined
      ? {}
      : {
          note: v1LineNote(substitution.phrase, ceilingCents),
          group: substitution.supplementReference,
          printedGroupMention: v1PrintedMention(substitution.phrase, ceilingCents),
        }),
  };
}

/** Une pièce v1 entière, telle que le rendu la lit. */
export function translateV1Document(state: InvoiceStateV1): InvoiceDocument {
  const { bodyVersion: _version, lines, ...head } = state;
  return { ...head, lines: translateV1Lines(lines, state.vat) };
}

/** La même pièce au corps v2, prête à être relue ou convertie. */
export function translateV1State(state: InvoiceStateV1): InvoiceStateV2 {
  return { ...translateV1Document(state), bodyVersion: 2 };
}
