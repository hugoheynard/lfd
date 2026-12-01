import type { SaleUnit } from "@lfd/money";

import { saleQuantityText } from "../../../domain/services/order-sheet-pdf-format.js";

/**
 * **Les mots de la remise de plafond d'un remplacement** — pur, partagés par
 * le bon du complément, la facture du mois et son Factur-X
 * (`plan-prix-du-remplacement.md`, § 2.3 bis et § 6.2). La remise porte sur
 * tout le complément : elle nomme TOUS les articles remplacés et la commande
 * d'origine, sans se ventiler ligne à ligne — une répartition que la facture
 * ne fait pas.
 */

/** Un article remplacé, tel que le papier le nomme. */
export interface ReplacedArticleWords {
  readonly productName: string;
  readonly quantity: number;
  readonly saleUnit: SaleUnit;
}

/** Ce que dit la remise : le complément est ramené au prix de ce qui avait été commandé. */
export const SUBSTITUTION_CEILING_WORDS = "ramené au prix commandé";

/** « Remplacement de 10 × Croissant, 4 × Pain aux raisins (CMD-1042) ». */
export function substitutionPhrase(
  replaced: readonly ReplacedArticleWords[],
  originOrderNumber: string,
): string {
  const articles = replaced
    .map((one) => `${saleQuantityText(one.quantity, one.saleUnit)} × ${one.productName}`)
    .join(", ");
  return `Remplacement de ${articles} (${originOrderNumber})`;
}

/**
 * « Complément de ORD-48 » : ce que la facture dit sous les lignes d'un
 * complément « article en plus », qui ne remplace rien.
 */
export function supplementPhrase(originOrderNumber: string): string {
  return `Complément de ${originOrderNumber}`;
}

/** Le motif de la remise de document : « Remplacement de … (CMD-…), ramené au prix commandé ». */
export function substitutionCeilingReason(phrase: string): string {
  return `${phrase}, ${SUBSTITUTION_CEILING_WORDS}`;
}

/**
 * « Remplacement de … (CMD-…) — ramené au prix commandé : −1,20 € HT » ;
 * le montant arrive écrit par le papier qui l'imprime, dans sa typographie.
 */
export function substitutionCeilingSentence(phrase: string, amount: string): string {
  return `${phrase} — ${SUBSTITUTION_CEILING_WORDS} : ${amount} HT`;
}
