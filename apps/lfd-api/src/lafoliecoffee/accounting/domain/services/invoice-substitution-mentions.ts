import type { InvoiceVatBreakdown } from "@lfd/money";

import {
  substitutionCeilingReason,
  substitutionCeilingSentence,
} from "../../../orders/supplement/domain/services/substitution-ceiling-wording.js";
import { substitutionCeilingKey } from "./invoice-discount-allowances.js";
import type { InvoiceLineSubstitution } from "./invoice-dossier.types.js";
import { euros } from "../../../../invoicing/documents/domain/services/invoice-pdf-wording.js";

/**
 * **Ce que la facture dit d'un complément de remplacement** — pur
 * (`plan-prix-du-remplacement.md`, § 2.3 bis et § 6.2). La remise de plafond
 * reste UNE remise de document (BG-20) sous la clé du complément ; le papier
 * l'imprime sous les lignes du complément, le Factur-X la cite en note de
 * chaque ligne (BT-127). Rien ici ne calcule : le montant se LIT dans la
 * ventilation figée, aucune ligne ne change de prix ni de montant.
 */

/** La remise de plafond du complément, HT en centimes, sommée sur ses taux ; 0 sans remise. */
export function substitutionCeilingCentsOf(
  vat: Pick<InvoiceVatBreakdown, "categories">,
  supplementReference: string,
): number {
  const key = substitutionCeilingKey(supplementReference);
  return vat.categories
    .flatMap((category) => category.allowances)
    .filter((part) => part.key === key)
    .reduce((total, part) => total + part.amountCents, 0);
}

/**
 * Sous les lignes du complément, sur le papier : « Remplacement de
 * 10 × Croissant (CMD-1042) — ramené au prix commandé : -0,80 € HT », ou la
 * seule phrase quand rien ne l'a ramené (un remplaçant moins cher).
 */
export function substitutionPrintedMention(
  substitution: InvoiceLineSubstitution,
  ceilingCents: number,
): string {
  return ceilingCents > 0
    ? substitutionCeilingSentence(substitution.phrase, euros(-ceilingCents))
    : substitution.phrase;
}

/**
 * BT-127 d'une ligne du complément : « Remplacement de … (CMD-…), ramené au
 * prix commandé par la remise de document » — la remise n'est pas sur la
 * ligne (BT-131 reste son montant au prix de la chaîne), la note dit où elle est.
 */
export function substitutionLineNote(
  substitution: InvoiceLineSubstitution,
  ceilingCents: number,
): string {
  return ceilingCents > 0
    ? `${substitutionCeilingReason(substitution.phrase)} par la remise de document`
    : substitution.phrase;
}
