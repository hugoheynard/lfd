import type { SaleUnit } from "@lfd/money";

import type { OrderSubstitution } from "../../../orders/supplement/domain/ports/order-substitutions.reader.js";
import type { SubstitutedOnNote } from "./undelivered-lines.js";

/**
 * **Ce qu'un bon dit d'un remplacement d'article** (`plan-pointage-avant-facture.md`,
 * § 35, partie 7) — pur. Le bon de la commande d'origine dit, sous « Non
 * livré », par quoi l'article a été remplacé ; le bon du complément dit ce
 * qu'il remplace.
 */

/** « En remplacement de 2 × Baguette tradition (CMD-1042) » : l'article, combien, et sa commande. */
export interface ReplacingMention {
  readonly productName: string;
  readonly quantity: number;
  readonly saleUnit: SaleUnit;
  readonly originOrderNumber: string;
}

/** Les articles de ce bon remplacés par un autre — le bon d'une commande d'origine. */
export function substitutedOnNote(
  substitutions: readonly OrderSubstitution[],
  note: { readonly orderId: string },
): readonly SubstitutedOnNote[] {
  return substitutions
    .filter((substitution) => substitution.originOrderId === note.orderId)
    .map((substitution) => ({
      sku: substitution.replaced.sku,
      saleUnit: substitution.replaced.saleUnit,
      replacedBy: substitution.replacements.map((replacement) => ({
        productName: replacement.productName,
        quantity: replacement.quantity,
        saleUnit: replacement.saleUnit,
        noteNumber: substitution.supplementNoteNumber,
      })),
    }));
}

/** Ce que ce bon remplace — le bon d'un complément de remplacement. */
export function replacingOf(
  substitutions: readonly OrderSubstitution[],
  note: { readonly orderId: string },
): readonly ReplacingMention[] {
  return substitutions
    .filter((substitution) => substitution.supplementOrderId === note.orderId)
    .map((substitution) => ({
      productName: substitution.replaced.productName,
      quantity: substitution.replaced.quantity,
      saleUnit: substitution.replaced.saleUnit,
      originOrderNumber: substitution.originOrderNumber,
    }));
}
