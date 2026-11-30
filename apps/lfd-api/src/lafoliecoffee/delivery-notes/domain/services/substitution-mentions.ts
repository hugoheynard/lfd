import type { SaleUnit } from "@lfd/money";

import type { OrderSubstitution } from "../../../orders/supplement/domain/ports/order-substitutions.reader.js";
import type { SubstitutedOnNote } from "./undelivered-lines.js";

/**
 * **Ce qu'un bon dit d'un remplacement d'article** (`le-pointage-et-les-rattrapages.md`, partie 7) — pur. Le bon de la commande d'origine dit, sous « Non
 * livré », par quoi l'article a été remplacé ; le bon du complément dit ce
 * qu'il remplace.
 */

/**
 * « En remplacement de 2 × Baguette tradition (CMD-1042) » : l'article, combien,
 * sa commande — et le remplaçant de SA paire, que le bon nomme quand il en
 * porte plusieurs. Absent d'une version figée avant les paires, qui se relit
 * telle qu'elle est sortie.
 */
export interface ReplacingMention {
  readonly productName: string;
  readonly quantity: number;
  readonly saleUnit: SaleUnit;
  readonly originOrderNumber: string;
  readonly replacement?: {
    readonly productName: string;
    readonly quantity: number;
    readonly saleUnit: SaleUnit;
  };
}

/** Les articles de ce bon remplacés par un autre, paire par paire — le bon d'une commande d'origine. */
export function substitutedOnNote(
  substitutions: readonly OrderSubstitution[],
  note: { readonly orderId: string },
): readonly SubstitutedOnNote[] {
  return substitutions
    .filter((substitution) => substitution.originOrderId === note.orderId)
    .flatMap((substitution) =>
      substitution.pairs.map(({ replaced, replacement }) => ({
        sku: replaced.sku,
        saleUnit: replaced.saleUnit,
        replacedBy: [
          {
            productName: replacement.productName,
            quantity: replacement.quantity,
            saleUnit: replacement.saleUnit,
            noteNumber: substitution.supplementNoteNumber,
          },
        ],
      })),
    );
}

/** Ce que ce bon remplace, paire par paire — le bon d'un complément de remplacement. */
export function replacingOf(
  substitutions: readonly OrderSubstitution[],
  note: { readonly orderId: string },
): readonly ReplacingMention[] {
  return substitutions
    .filter((substitution) => substitution.supplementOrderId === note.orderId)
    .flatMap((substitution) =>
      substitution.pairs.map(({ replaced, replacement }) => ({
        productName: replaced.productName,
        quantity: replaced.quantity,
        saleUnit: replaced.saleUnit,
        originOrderNumber: substitution.originOrderNumber,
        replacement: {
          productName: replacement.productName,
          quantity: replacement.quantity,
          saleUnit: replacement.saleUnit,
        },
      })),
    );
}

/**
 * La remise de plafond du complément que ce bon porte, HT en centimes —
 * `null` quand le bon n'est pas celui d'un complément de remplacement, ou que
 * rien ne l'a ramené au prix commandé.
 */
export function replacingCeilingOf(
  substitutions: readonly OrderSubstitution[],
  note: { readonly orderId: string },
): number | null {
  return (
    substitutions.find((substitution) => substitution.supplementOrderId === note.orderId)
      ?.ceilingCents ?? null
  );
}
