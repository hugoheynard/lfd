import type { InvoiceVatBreakdown } from "@lfd/money";

import type { InvoiceDocumentLine } from "../../../../invoicing/channels/documents/index.js";
import type { InvoiceLineInput } from "../../../../invoicing/channels/body/index.js";
import { GIFT_LINE_LABEL } from "./invoice-gift-line.js";
import {
  substitutionCeilingCentsOf,
  substitutionLineNote,
  substitutionPrintedMention,
} from "./invoice-substitution-mentions.js";

/**
 * **Les lignes du corps v2, composées par l'application**
 * (`documentation/comptabilite/facturation/le-bloc-invoicing.md`, § 5).
 * Le corps v2 ne sait pas ce qu'est une commande : il reçoit des lignes
 * génériques et les textes qu'il imprime, tout écrits. C'est ici que les
 * mots du commerce deviennent ces textes :
 *
 * - le SKU devient la référence de l'article (BT-155) ;
 * - la remise d'une promotion dans le prix devient une remise de ligne
 *   (BT-148 brut, motifs = les noms des promotions) ;
 * - le complément d'un remplacement devient un groupe, la phrase imprimée
 *   sous sa dernière ligne et la note BT-127 de chacune — le montant de la
 *   remise de plafond LU dans la ventilation figée, jamais recalculé ;
 * - un cadeau dont la valeur n'a pas été enregistrée dit « Offert » en note :
 *   sans prix brut, il n'y a pas de remise à écrire.
 *
 * Pur. Le devis de période l'appelle aussi : il imprime ses lignes par le
 * même tableau que la facture qu'il annonce.
 */
export function invoiceDocumentLinesOf(
  lines: readonly BilledLineInput[],
  vat: Pick<InvoiceVatBreakdown, "categories">,
): InvoiceDocumentLine[] {
  return lines.map((line) => documentLineOf(line, vat));
}

/** Une ligne à composer, et si elle est le cadeau d'une commande. */
export interface BilledLineInput extends InvoiceLineInput {
  readonly gift?: true;
}

function documentLineOf(
  line: BilledLineInput,
  vat: Pick<InvoiceVatBreakdown, "categories">,
): InvoiceDocumentLine {
  const { priceDiscount, substitution } = line;
  const ceilingCents =
    substitution === undefined
      ? 0
      : substitutionCeilingCentsOf(vat, substitution.supplementReference);
  return {
    label: line.label,
    itemReference: line.sku,
    unitCode: line.unitCode,
    quantityThousandths: line.quantityThousandths,
    unitPriceMillicents: line.unitPriceMillicents,
    vatRate: line.vatRate,
    amountCents: line.amountCents,
    ...(line.roundingCents === undefined ? {} : { roundingCents: line.roundingCents }),
    ...(priceDiscount === undefined
      ? {}
      : {
          grossUnitPriceMillicents: priceDiscount.grossUnitPriceMillicents,
          allowanceReasons: [...priceDiscount.labels],
        }),
    ...(line.gift === true && priceDiscount === undefined ? { note: GIFT_LINE_LABEL } : {}),
    ...(substitution === undefined
      ? {}
      : {
          note: substitutionLineNote(substitution, ceilingCents),
          group: substitution.supplementReference,
          printedGroupMention: substitutionPrintedMention(substitution, ceilingCents),
        }),
  };
}
