import { SUBSTITUTION_CEILING_LABEL, type SubstitutionReadPricing } from "@lfd/contracts";

import type { OrderDiscountLabel } from "../../../orders/domain/entities/order-shapes.js";
import type { SupplementDraftInput } from "../../../orders/domain/entities/order-supplement.js";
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
import type { DeliveryNoteSource, DeliveryNoteState } from "../entities/delivery-note.js";
import {
  SubstitutionRefusedError,
  SubstitutionTargetMissedError,
} from "../errors/substitution-errors.js";
import {
  sameDeliveredSeen,
  type DeliveredCorrectionOutcome,
  type DeliveredCorrectionSeen,
} from "./delivered-correction-outcome.js";
import { withOfferedReplacements, type SubstitutionSupplement } from "./offered-replacements.js";
import { substitutionTargetOf } from "./substitution-invoice-target.js";
import {
  isBilled,
  ensureReplacementsFit,
  singleReplacedRateOf,
  type ReplacedArticle,
  type SubstitutedLine,
} from "./substitution-lines.js";

export type { SubstitutionSupplement } from "./offered-replacements.js";
export {
  substitutionDepartingOf,
  type ReplacedArticle,
  type ReplacedRequest,
  type SubstitutedLine,
  type SubstitutionLineRequest,
} from "./substitution-lines.js";

/**
 * **Le remplacement d'un article, par une seule fonction pure**
 * (`le-pointage-et-les-rattrapages.md`, « `seen`, par une seule fonction
 * pure », et partie 7) — l'aperçu, la proposition et le geste sous verrou
 * l'appellent tous.
 *
 * La correction du bon remis (P6) retire les articles remplacés ; les
 * remplaçants entrent par un seul complément (P7), au prix choisi pour le
 * geste entier :
 *
 * - `as_ordered` : plafonné à la base HT que la facture du mois perd sur le
 *   taux du remplacé (`substitutionTargetOf`) — la facture reste la même au
 *   centime, ou le client paie moins ; toutes les lignes au même taux ;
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
  /** Le bon après, quand la cible ne se lit pas sur le bon corrigé (ses gestes commerciaux à part). */
  readonly after?: Pick<DeliveryNoteState, "lines" | "terms">;
  /** Les remises de panier figées de la commande, dans l'ordre d'application. */
  readonly discounts: readonly FrozenBasketDiscount[];
}

/** L'issue : la correction, le complément composé, et ce que le client paie avant et après. */
export interface SubstitutionOutcome<T extends DeliveryNoteSource> {
  readonly correction: DeliveredCorrectionOutcome<T>;
  readonly supplement: SupplementOutcome;
  /** Les articles remplacés, dans l'ordre de la saisie. */
  readonly replaced: readonly ReplacedArticle[];
  readonly ceilingCents: number;
  /** TTC : le bon remis avant le geste. */
  readonly totalBeforeCents: number;
  /** TTC : le bon corrigé plus le complément — jamais plus que `totalBeforeCents`, sauf au prix du remplacement. */
  readonly totalAfterCents: number;
  readonly seen: SubstitutionSeen;
}

/**
 * L'issue d'un remplacement : chaque remplaçant au taux de son remplacé, le
 * plafond du prix choisi, puis le complément composé avec ce verdict. Le remplaçant
 * d'une pièce offerte est offert ({@link withOfferedReplacements}) : il n'entre ni dans
 * le prix, ni dans le plafond.
 *
 * @throws {SubstitutionRefusedError} un remplaçant est un article remplacé,
 *   n'a pas le taux de son remplacé, ou remplace sur deux lignes ; au plafond
 *   d'hier, rien ne baisse ; au prix d'origine, deux taux remplacés, une
 *   commande sans société, un autre taux qui bouge, une cible nulle.
 * @throws {SubstitutionTargetMissedError} le complément dépasse la cible.
 * @throws les refus de `Order.supplement` (un total nul).
 */
export function substitutionOutcomeOf<T extends DeliveryNoteSource>(
  correction: DeliveredCorrectionOutcome<T>,
  lines: readonly SubstitutedLine[],
  supplement: SubstitutionSupplement,
  pricing: SubstitutionPricingInput,
): SubstitutionOutcome<T> {
  const reference = correction.source.orderNumber;
  const { origin, draft } = withOfferedReplacements(reference, lines, supplement);
  const ceiling = ceilingOf(correction, lines, { asked: supplement.draft, billed: draft }, pricing);
  const composed = supplementOutcomeOf(origin, {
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
    replaced: lines.map((line) => line.replaced),
    ceilingCents,
    totalBeforeCents: correction.billableBeforeCents,
    totalAfterCents: correction.billableAfterCents + composed.seen.totalCents,
    seen,
  };
}

/**
 * Le plafond du prix choisi, refus compris ; `null` au prix du remplacement.
 * Au prix d'origine, les taux remplacés se jugent en tête ; puis les
 * remplaçants : un mauvais article ne mérite pas qu'on calcule sa cible. Un complément
 * où rien ne se facture n'a rien à plafonner.
 */
function ceilingOf<T extends DeliveryNoteSource>(
  correction: DeliveredCorrectionOutcome<T>,
  lines: readonly SubstitutedLine[],
  {
    asked,
    billed,
  }: { readonly asked: SupplementDraftInput; readonly billed: SupplementDraftInput },
  pricing: SubstitutionPricingInput,
): BasketCeiling | null {
  const reference = correction.source.orderNumber;
  // Les lignes dont il reste quelque chose à payer : seules elles ont un taux à tenir.
  const charged = lines.filter((line) => isBilled(billed, line.replacementSku));
  if (charged.length === 0) {
    ensureReplacementsFit(reference, lines, asked, billed);
    return null;
  }
  switch (pricing.pricing) {
    case "replacement":
      ensureReplacementsFit(reference, lines, asked, billed);
      return null;
    case "legacy_ceiling": {
      const dropCents = correction.billableBeforeCents - correction.billableAfterCents;
      if (dropCents <= 0) {
        throw new SubstitutionRefusedError(reference, { kind: "no_drop" });
      }
      ensureReplacementsFit(reference, lines, asked, billed);
      return {
        maxNetHtCents: ceilingNetHtOf(dropCents, singleReplacedRateOf(reference, charged)),
        label: SUBSTITUTION_CEILING,
      };
    }
    case "as_ordered": {
      const vatRate = singleReplacedRateOf(reference, charged);
      // Un bon `exact_ht` (sans société) porte ses TTC : sa base HT ne fait pas foi.
      if (pricing.before.terms !== null && pricing.before.terms.ttcTerms !== null) {
        throw new SubstitutionRefusedError(reference, { kind: "without_company" });
      }
      ensureReplacementsFit(reference, lines, asked, billed);
      const target = substitutionTargetOf({
        reference,
        createdAt: pricing.before.plannedAt,
        before: pricing.before,
        after: pricing.after ?? correction.source,
        discounts: pricing.discounts,
        vatRate,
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

/** La remise de plafond que le complément a composée ; 0 sous le plafond. */
function ceilingCentsOf(supplement: SupplementOutcome): number {
  return supplement.order
    .amounts()
    .discounts.filter((discount) => discount.kind === CEILING_DISCOUNT_KIND)
    .reduce((sum, discount) => sum + discount.amountCents, 0);
}
