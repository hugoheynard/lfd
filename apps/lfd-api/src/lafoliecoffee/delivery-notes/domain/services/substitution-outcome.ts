import { SUBSTITUTION_CEILING_LABEL, type SubstitutionReadPricing } from "@lfd/contracts";
import type { SaleUnit } from "@lfd/money";

import type { OrderDiscountLabel } from "../../../orders/domain/entities/order-shapes.js";
import type {
  SupplementDraftInput,
  SupplementOrigin,
} from "../../../orders/domain/entities/order-supplement.js";
import type { DepartingQuantity } from "../../../orders/domain/entities/shortfall-decision.js";
import { CEILING_DISCOUNT_KIND } from "../../../orders/domain/entities/order-basket-discounts.js";
import { ceilingNetHtOf } from "../../../orders/domain/services/basket-ceiling.js";
import type { BasketCeiling } from "../../../orders/domain/services/basket-pricing-context.js";
import type { FrozenBasketDiscount } from "../../../orders/domain/services/frozen-basket-discounts.js";
import {
  sameSupplementSeen,
  supplementOutcomeOf,
  type SupplementOutcome,
  type SupplementSeen,
} from "../../../orders/supplement/domain/services/supplement-outcome.js";
import type {
  DeliveryNote,
  DeliveryNoteSource,
  DeliveryNoteState,
} from "../entities/delivery-note.js";
import {
  SubstitutionRefusedError,
  SubstitutionTargetMissedError,
} from "../errors/substitution-errors.js";
import {
  sameDeliveredSeen,
  type DeliveredCorrectionOutcome,
  type DeliveredCorrectionSeen,
} from "./delivered-correction-outcome.js";
import { substitutionTargetOf } from "./substitution-invoice-target.js";

/**
 * **Le remplacement d'un article, par une seule fonction pure**
 * (`le-pointage-et-les-rattrapages.md`, « `seen`, par une seule fonction
 * pure », et partie 7) — l'aperçu, la proposition et le geste sous verrou
 * l'appellent tous.
 *
 * La correction du bon remis (P6) retire l'article remplacé ; le remplaçant
 * entre par un complément (P7) au prix choisi :
 *
 * - `as_ordered` : plafonné à la base HT que la facture du mois perd sur le
 *   taux du remplacé (`substitutionTargetOf`) — la facture reste la même au
 *   centime, ou le client paie moins ;
 * - `replacement` : sans plafond, au prix de la chaîne ;
 * - `legacy_ceiling` (une proposition d'avant le choix) : plafonné à la baisse
 *   TTC du bon, traduite en HT.
 *
 * Le plafond est un verdict de `priceBasket`, et le complément le compose
 * lui-même. Le client ne paie jamais plus qu'avant, sauf au prix du
 * remplacement.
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

/** Ce que l'auteur a vu : la correction, le complément, la remise de plafond (HT) et le prix choisi. */
export interface SubstitutionSeen {
  readonly correction: DeliveredCorrectionSeen;
  readonly supplement: SupplementSeen;
  readonly ceilingCents: number;
  readonly pricing: SubstitutionReadPricing;
}

/** Le prix choisi, et le bon d'origine tel que la facture le lit avant la correction. */
export interface SubstitutionPricingInput {
  readonly pricing: SubstitutionReadPricing;
  readonly before: Pick<DeliveryNoteState, "lines" | "terms" | "plannedAt">;
  /** Les remises de panier figées de la commande, dans l'ordre d'application. */
  readonly discounts: readonly FrozenBasketDiscount[];
}

/** L'issue : la correction, le complément composé, et ce que le client paie avant et après. */
export interface SubstitutionOutcome<T extends DeliveryNoteSource> {
  readonly correction: DeliveredCorrectionOutcome<T>;
  readonly supplement: SupplementOutcome;
  readonly replaced: ReplacedArticle;
  readonly ceilingCents: number;
  /** TTC : le bon remis avant le geste. */
  readonly totalBeforeCents: number;
  /** TTC : le bon corrigé plus le complément — jamais plus que `totalBeforeCents`, sauf au prix du remplacement. */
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
 * L'issue d'un remplacement : le remplaçant au taux du remplacé, le plafond
 * du prix choisi, puis le complément composé avec ce verdict.
 *
 * @throws {SubstitutionRefusedError} le remplaçant est l'article remplacé ou
 *   n'a pas son taux ; au plafond d'hier, rien ne baisse ; au prix d'origine,
 *   une commande sans société, un autre taux qui bouge, une cible nulle.
 * @throws {SubstitutionTargetMissedError} le complément dépasse la cible.
 * @throws les refus de `Order.supplement` (un total nul).
 */
export function substitutionOutcomeOf<T extends DeliveryNoteSource>(
  correction: DeliveredCorrectionOutcome<T>,
  replaced: ReplacedArticle,
  supplement: SubstitutionSupplement,
  pricing: SubstitutionPricingInput,
): SubstitutionOutcome<T> {
  const reference = correction.source.orderNumber;
  const ceiling = ceilingOf(correction, replaced, supplement.draft, pricing);
  const draft = supplement.draft;
  const composed = supplementOutcomeOf(supplement.origin, {
    ...draft,
    pricing: { ...draft.pricing, verdicts: { ...draft.pricing.verdicts, ceiling } },
  });
  if (pricing.pricing === "as_ordered" && ceiling !== null) {
    ensureTargetHeld(reference, composed, ceiling.maxNetHtCents);
  }
  const ceilingCents = ceilingCentsOf(composed);
  const seen: SubstitutionSeen = {
    correction: {
      billableBeforeCents: correction.billableBeforeCents,
      billableAfterCents: correction.billableAfterCents,
    },
    supplement: composed.seen,
    ceilingCents,
    pricing: pricing.pricing,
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

/**
 * Le plafond du prix choisi, refus compris ; `null` au prix du remplacement.
 * Le remplaçant est jugé d'abord : un mauvais article ne mérite pas qu'on
 * calcule sa cible.
 */
function ceilingOf<T extends DeliveryNoteSource>(
  correction: DeliveredCorrectionOutcome<T>,
  replaced: ReplacedArticle,
  draft: SupplementDraftInput,
  pricing: SubstitutionPricingInput,
): BasketCeiling | null {
  const reference = correction.source.orderNumber;
  switch (pricing.pricing) {
    case "replacement":
      ensureReplacementFits(reference, replaced, draft);
      return null;
    case "legacy_ceiling": {
      const dropCents = correction.billableBeforeCents - correction.billableAfterCents;
      if (dropCents <= 0) {
        throw new SubstitutionRefusedError(reference, { kind: "no_drop" });
      }
      ensureReplacementFits(reference, replaced, draft);
      return {
        maxNetHtCents: ceilingNetHtOf(dropCents, replaced.vatRate),
        label: SUBSTITUTION_CEILING,
      };
    }
    case "as_ordered": {
      // Un bon `exact_ht` (sans société) porte ses TTC : sa base HT ne fait pas foi.
      if (pricing.before.terms !== null && pricing.before.terms.ttcTerms !== null) {
        throw new SubstitutionRefusedError(reference, { kind: "without_company" });
      }
      ensureReplacementFits(reference, replaced, draft);
      const target = substitutionTargetOf({
        reference,
        createdAt: pricing.before.plannedAt,
        before: pricing.before,
        after: correction.source,
        discounts: pricing.discounts,
        vatRate: replaced.vatRate,
      });
      return { maxNetHtCents: target, label: SUBSTITUTION_CEILING };
    }
  }
}

/** Au prix d'origine, le complément ne dépasse jamais la base que le bon perd. */
function ensureTargetHeld(reference: string, composed: SupplementOutcome, target: number): void {
  if (composed.seen.totalHtCents > target) {
    throw new SubstitutionTargetMissedError(reference, composed.seen.totalHtCents, target);
  }
}

/** `seen` vu par l'auteur, et celui d'aujourd'hui : la correction, le complément, le plafond, le prix. */
export function sameSubstitutionSeen(actual: SubstitutionSeen, seen: SubstitutionSeen): boolean {
  return (
    sameDeliveredSeen(actual.correction, seen.correction) &&
    sameSupplementSeen(actual.supplement, seen.supplement) &&
    actual.ceilingCents === seen.ceilingCents &&
    actual.pricing === seen.pricing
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
