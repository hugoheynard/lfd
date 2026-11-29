import { SUBSTITUTION_CEILING_LABEL } from "@lfd/contracts";
import type { SaleUnit } from "@lfd/money";

import type { OrderDiscountLabel } from "../../../orders/domain/entities/order-shapes.js";
import type {
  SupplementDraftInput,
  SupplementOrigin,
} from "../../../orders/domain/entities/order-supplement.js";
import type { DepartingQuantity } from "../../../orders/domain/entities/shortfall-decision.js";
import { CEILING_DISCOUNT_KIND } from "../../../orders/domain/entities/order-basket-discounts.js";
import { ceilingNetHtOf } from "../../../orders/domain/services/basket-ceiling.js";
import {
  sameSupplementSeen,
  supplementOutcomeOf,
  type SupplementOutcome,
  type SupplementSeen,
} from "../../../orders/supplement/domain/services/supplement-outcome.js";
import type { DeliveryNote, DeliveryNoteSource } from "../entities/delivery-note.js";
import { SubstitutionRefusedError } from "../errors/substitution-errors.js";
import {
  sameDeliveredSeen,
  type DeliveredCorrectionOutcome,
  type DeliveredCorrectionSeen,
} from "./delivered-correction-outcome.js";

/**
 * **Le remplacement d'un article, par une seule fonction pure**
 * (`plan-pointage-avant-facture.md`, § 35, « `seen`, par une seule fonction
 * pure », et partie 7) — l'aperçu, la proposition et le geste sous verrou
 * l'appellent tous.
 *
 * La correction du bon remis (P6) dit combien le bon baisse ; le remplaçant
 * entre par un complément (P7) dont les marchandises remisées ne coûtent
 * jamais plus que cette baisse : le plafond est le verdict de `priceBasket`,
 * et le complément le compose lui-même. Le client ne paie jamais plus qu'avant.
 */

/** Le libellé figé de la remise de plafond, dans les trois langues du libellé de remise. */
export const SUBSTITUTION_CEILING: OrderDiscountLabel = {
  fr: SUBSTITUTION_CEILING_LABEL,
  en: "Brought back to the price of the replaced item",
  it: "Riportato al prezzo dell'articolo sostituito",
};

/** L'article remplacé, tel que la saisie le dit. */
export interface ReplacedRequest {
  readonly sku: string;
  readonly quantity: number;
}

/** L'article remplacé, tel que le bon remis le porte. */
export interface ReplacedArticle {
  readonly sku: string;
  readonly productName: string;
  readonly quantity: number;
  readonly saleUnit: SaleUnit;
  readonly vatRate: number;
}

/** Ce que l'auteur a vu : la correction, le complément, et la remise de plafond (HT). */
export interface SubstitutionSeen {
  readonly correction: DeliveredCorrectionSeen;
  readonly supplement: SupplementSeen;
  readonly ceilingCents: number;
}

/** L'issue : la correction, le complément composé, et ce que le client paie avant et après. */
export interface SubstitutionOutcome<T extends DeliveryNoteSource> {
  readonly correction: DeliveredCorrectionOutcome<T>;
  readonly supplement: SupplementOutcome;
  readonly replaced: ReplacedArticle;
  readonly ceilingCents: number;
  /** TTC : le bon remis avant le geste. */
  readonly totalBeforeCents: number;
  /** TTC : le bon corrigé plus le complément — jamais plus que `totalBeforeCents`. */
  readonly totalAfterCents: number;
  readonly seen: SubstitutionSeen;
}

/** Le complément tel que les commandes l'ont préparé : ce qu'il recopie, et son panier chiffré. */
export interface SubstitutionSupplement {
  readonly origin: SupplementOrigin;
  readonly draft: SupplementDraftInput;
}

/**
 * **Le livré, une fois l'article remplacé retiré** : chaque article de la
 * commande à la quantité de son bon remis, l'article remplacé moins ce qui
 * l'a été. Pur ; la saisie se juge ensuite comme toute correction
 * (`deliveredQuantitiesOf`).
 *
 * @throws {SubstitutionRefusedError} l'article n'est pas sur le bon, ou en quantité moindre.
 */
export function substitutionDepartingOf(
  order: Pick<DeliveryNoteSource, "orderNumber" | "lines">,
  note: DeliveryNote,
  replaced: ReplacedRequest,
): { readonly departing: readonly DepartingQuantity[]; readonly replaced: ReplacedArticle } {
  const noteLines = note.toState().lines;
  const onNote = (sku: string): number =>
    noteLines.filter((line) => line.sku === sku).reduce((sum, line) => sum + line.quantity, 0);
  const line = noteLines.find((candidate) => candidate.sku === replaced.sku);
  const available = onNote(replaced.sku);
  if (line === undefined || available < replaced.quantity) {
    throw new SubstitutionRefusedError(order.orderNumber, {
      kind: "replaced_not_on_note",
      sku: line?.productName ?? replaced.sku,
      onNote: available,
      asked: replaced.quantity,
    });
  }
  const skus = [...new Set(order.lines.map((ordered) => ordered.sku))];
  return {
    departing: skus.map((sku) => ({
      sku,
      quantity: onNote(sku) - (sku === replaced.sku ? replaced.quantity : 0),
    })),
    replaced: {
      sku: line.sku,
      productName: line.productName,
      quantity: replaced.quantity,
      saleUnit: line.saleUnit,
      vatRate: line.vatRate,
    },
  };
}

/**
 * L'issue d'un remplacement : le plafond tiré de la baisse du bon
 * (`billableBeforeCents − billableAfterCents`, TTC, que la correction rend),
 * traduit en HT au taux de l'article remplacé, puis le complément composé
 * avec ce verdict. Le remplaçant doit avoir ce taux : la remise reste alors
 * sur un seul taux, et le plafond tient en TTC comme en HT.
 *
 * @throws {SubstitutionRefusedError} rien ne baisse, le remplaçant est
 *   l'article remplacé, ou n'a pas son taux.
 * @throws les refus de `Order.supplement` (un total nul).
 */
export function substitutionOutcomeOf<T extends DeliveryNoteSource>(
  correction: DeliveredCorrectionOutcome<T>,
  replaced: ReplacedArticle,
  supplement: SubstitutionSupplement,
): SubstitutionOutcome<T> {
  const reference = correction.source.orderNumber;
  const dropCents = correction.billableBeforeCents - correction.billableAfterCents;
  if (dropCents <= 0) {
    throw new SubstitutionRefusedError(reference, { kind: "no_drop" });
  }
  ensureReplacementFits(reference, replaced, supplement.draft);
  const { pricing } = supplement.draft;
  const composed = supplementOutcomeOf(supplement.origin, {
    ...supplement.draft,
    pricing: {
      ...pricing,
      verdicts: {
        ...pricing.verdicts,
        ceiling: {
          maxNetHtCents: ceilingNetHtOf(dropCents, replaced.vatRate),
          label: SUBSTITUTION_CEILING,
        },
      },
    },
  });
  const ceilingCents = ceilingCentsOf(composed);
  const seen: SubstitutionSeen = {
    correction: {
      billableBeforeCents: correction.billableBeforeCents,
      billableAfterCents: correction.billableAfterCents,
    },
    supplement: composed.seen,
    ceilingCents,
  };
  return {
    correction,
    supplement: composed,
    replaced,
    ceilingCents,
    totalBeforeCents: correction.billableBeforeCents,
    totalAfterCents: correction.billableAfterCents + composed.seen.totalCents,
    seen,
  };
}

/** `seen` vu par l'auteur, et celui d'aujourd'hui : la correction, le complément, le plafond. */
export function sameSubstitutionSeen(actual: SubstitutionSeen, seen: SubstitutionSeen): boolean {
  return (
    sameDeliveredSeen(actual.correction, seen.correction) &&
    sameSupplementSeen(actual.supplement, seen.supplement) &&
    actual.ceilingCents === seen.ceilingCents
  );
}

/** Le remplaçant n'est pas l'article remplacé, et il a son taux. */
function ensureReplacementFits(
  reference: string,
  replaced: ReplacedArticle,
  draft: SupplementDraftInput,
): void {
  for (const line of draft.pricing.context.lines) {
    if (line.sku === replaced.sku) {
      throw new SubstitutionRefusedError(reference, {
        kind: "same_article",
        product: replaced.productName,
      });
    }
    if (line.vatRate !== replaced.vatRate) {
      throw new SubstitutionRefusedError(reference, {
        kind: "vat_rate_differs",
        replaced: replaced.productName,
        replacedRate: replaced.vatRate,
        replacement: line.productName,
        replacementRate: line.vatRate,
      });
    }
  }
}

/** La remise de plafond que le complément a composée ; 0 sous le plafond. */
function ceilingCentsOf(supplement: SupplementOutcome): number {
  return supplement.order
    .amounts()
    .discounts.filter((discount) => discount.kind === CEILING_DISCOUNT_KIND)
    .reduce((sum, discount) => sum + discount.amountCents, 0);
}
