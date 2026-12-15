import type { SubstitutionPricing } from "@lfd/contracts";

import type { FrozenBasketDiscount } from "../../../orders/domain/services/frozen-basket-discounts.js";
import {
  gestureSupplementOutcomeOf,
  sameSupplementSeen,
  supplementOutcomeOf,
  type SupplementOutcome,
  type SupplementSeen,
} from "../../../orders/supplement/domain/services/supplement-outcome.js";
import type { DeliveryNoteSource, DeliveryNoteState } from "../entities/delivery-note.js";
import {
  DeliveredReviewCompositionError,
  DeliveredReviewInputInvalidError,
} from "../errors/delivered-review-errors.js";
import {
  sameDeliveredSeen,
  type DeliveredCorrectionOutcome,
  type DeliveredCorrectionSeen,
} from "./delivered-correction-outcome.js";
import { ceiledOf, freedOf, keptOf, type DeliveredReviewSaid } from "./delivered-review-lines.js";
import type { ReplacedArticle, SubstitutedLine } from "./substitution-lines.js";
import { substitutionOutcomeOf, type SubstitutionSupplement } from "./substitution-outcome.js";

/**
 * **Ce que l'auteur a vu d'une revue du bon remis** : les deux totaux du bon
 * (`null` : le bon ne change pas), ceux du complément (`null` : aucun), la
 * remise de plafond (HT) et le prix des remplaçants.
 */
export interface DeliveredReviewSeen {
  readonly correction: DeliveredCorrectionSeen | null;
  readonly supplement: SupplementSeen | null;
  /**
   * Le second complément — les articles en plus, à part des remplaçants
   * ramenés au prix d'origine ; `null` : un seul complément, ou aucun.
   */
  readonly extrasSupplement: SupplementSeen | null;
  /** Le complément des gestes commerciaux ; `null` : aucun geste. */
  readonly gestureSupplement: SupplementSeen | null;
  readonly ceilingCents: number;
  readonly replacementPricing: SubstitutionPricing | null;
}

/**
 * Vrai : la revue écrit DEUX compléments. Au prix d'origine, la remise de
 * plafond se pose sur tout son complément : des articles en plus — ou les
 * remplaçants d'articles laissés au client, ou de repris au prix du
 * remplaçant, qui se tarifent comme eux — y seraient ramenés avec les
 * remplaçants au prix d'origine. Ils partent donc dans un complément à eux,
 * tarifé comme tout article en plus.
 */
export function splitsSupplements(
  request: Pick<DeliveredReviewSaid, "replacements" | "replacementPricing" | "extras">,
): boolean {
  return (
    ceiledOf(request).length > 0 &&
    request.extras.length + keptOf(request.replacements).length + freedOf(request).length > 0
  );
}

/** Ce que la composition lit : le bon tel qu'il est, le bon corrigé, et le complément préparé. */
export interface DeliveredReviewInput<T extends DeliveryNoteSource> {
  readonly reference: string;
  /** TTC : le bon remis tel que la facture le compte aujourd'hui. */
  readonly billableBeforeCents: number;
  /** Le bon corrigé et remplacé ; `null` : le bon ne change pas. */
  readonly correction: DeliveredCorrectionOutcome<T> | null;
  /**
   * Le bon APRÈS la correction du livré et AVANT les remplacements, calculé
   * en mémoire : l'état « avant » de la cible au prix d'origine (§ 2.7).
   * `null` : le bon ne change pas.
   */
  readonly corrected: Pick<DeliveryNoteState, "lines" | "terms" | "plannedAt"> | null;
  /** Les remplacements REPRIS, jugés ; un remplacement laissé n'en a pas : le bon le garde. */
  readonly lines: readonly SubstitutedLine[];
  /** Le complément préparé : remplaçants et articles en plus ; `null` : aucun. */
  readonly supplement: SubstitutionSupplement | null;
  /** Le second complément, les articles en plus seuls (`splitsSupplements`) ; `null` sinon. */
  readonly extrasSupplement: SubstitutionSupplement | null;
  /** Le complément des gestes commerciaux, préparé ; absent ou `null` : aucun geste. */
  readonly gestureSupplement?: SubstitutionSupplement | null;
  readonly replacementPricing: SubstitutionPricing | null;
  /** Les remises de panier figées de la commande, dans l'ordre d'application. */
  readonly discounts: readonly FrozenBasketDiscount[];
}

/** L'issue : le bon corrigé, le complément composé, ce que le client paie avant et après. */
export interface DeliveredReviewOutcome<T extends DeliveryNoteSource> {
  readonly correction: DeliveredCorrectionOutcome<T> | null;
  readonly supplement: SupplementOutcome | null;
  /** Le second complément composé ; `null` : un seul, ou aucun. */
  readonly extrasSupplement: SupplementOutcome | null;
  /** Le complément des gestes composé ; `null` : aucun geste. */
  readonly gestureSupplement: SupplementOutcome | null;
  readonly replaced: readonly ReplacedArticle[];
  readonly ceilingCents: number;
  readonly totalBeforeCents: number;
  readonly totalAfterCents: number;
  readonly seen: DeliveredReviewSeen;
}

/**
 * **L'issue d'une revue du bon remis, par une seule fonction pure**
 * (`plan-revoir-le-bon-remis.md`, § 2.7) — l'aperçu, la proposition et le
 * geste sous verrou l'appellent tous.
 *
 * Les remplacements se mesurent sur le bon DÉJÀ corrigé : la cible « au prix
 * d'origine » est la base HT que le remplacement, seul, fait perdre à la
 * facture — `substitutionTargetOf` entre le bon corrigé (avant) et le bon
 * corrigé moins les remplacés (après), par le code même de la facture. Aucun
 * état intermédiaire n'est écrit.
 *
 * @throws les refus du remplacement (`substitutionOutcomeOf`) et du complément.
 */
export function deliveredReviewOutcomeOf<T extends DeliveryNoteSource>(
  input: DeliveredReviewInput<T>,
): DeliveredReviewOutcome<T> {
  const { correction, supplement, corrected } = input;
  if (input.lines.length > 0) {
    if (correction === null || supplement === null || corrected === null) {
      throw new DeliveredReviewCompositionError(input.reference);
    }
    return withGesture(
      input,
      withExtras(input, replacedOutcomeOf(input, correction, supplement, corrected)),
    );
  }
  const composed =
    supplement === null ? null : supplementOutcomeOf(supplement.origin, supplement.draft);
  const afterNote = correction?.billableAfterCents ?? input.billableBeforeCents;
  return withGesture(input, {
    correction,
    supplement: composed,
    extrasSupplement: null,
    gestureSupplement: null,
    replaced: [],
    ceilingCents: 0,
    totalBeforeCents: input.billableBeforeCents,
    totalAfterCents: afterNote + (composed?.seen.totalCents ?? 0),
    seen: {
      correction: correction === null ? null : seenOfCorrection(correction),
      supplement: composed?.seen ?? null,
      extrasSupplement: null,
      gestureSupplement: null,
      ceilingCents: 0,
      // Des remplacements tous laissés au client : le prix choisi, sans plafond.
      replacementPricing: input.replacementPricing,
    },
  });
}

/** Les remplacements, mesurés sur le bon corrigé : la fonction pure du remplacement, avant = bon corrigé. */
function replacedOutcomeOf<T extends DeliveryNoteSource>(
  input: DeliveredReviewInput<T>,
  correction: DeliveredCorrectionOutcome<T>,
  supplement: SubstitutionSupplement,
  corrected: NonNullable<DeliveredReviewInput<T>["corrected"]>,
): DeliveredReviewOutcome<T> {
  const pricing = input.replacementPricing;
  if (pricing === null) {
    throw new DeliveredReviewInputInvalidError(input.reference, { kind: "pricing_missing" });
  }
  const outcome = substitutionOutcomeOf(correction, input.lines, supplement, {
    pricing,
    before: corrected,
    discounts: input.discounts,
  });
  return {
    correction,
    supplement: outcome.supplement,
    extrasSupplement: null,
    gestureSupplement: null,
    replaced: outcome.replaced,
    ceilingCents: outcome.ceilingCents,
    totalBeforeCents: input.billableBeforeCents,
    totalAfterCents: outcome.totalAfterCents,
    seen: {
      correction: seenOfCorrection(correction),
      supplement: outcome.supplement.seen,
      extrasSupplement: null,
      gestureSupplement: null,
      ceilingCents: outcome.ceilingCents,
      replacementPricing: pricing,
    },
  };
}

/** Le second complément, s'il y en a un : composé sans plafond, ajouté au total et à `seen`. */
function withExtras<T extends DeliveryNoteSource>(
  input: DeliveredReviewInput<T>,
  outcome: DeliveredReviewOutcome<T>,
): DeliveredReviewOutcome<T> {
  if (input.extrasSupplement === null) {
    return outcome;
  }
  const extras = supplementOutcomeOf(input.extrasSupplement.origin, input.extrasSupplement.draft);
  return {
    ...outcome,
    extrasSupplement: extras,
    totalAfterCents: outcome.totalAfterCents + extras.seen.totalCents,
    seen: { ...outcome.seen, extrasSupplement: extras.seen },
  };
}

/**
 * Le complément des gestes, s'il y en a un : composé sans plafond (il peut
 * valoir zéro), ajouté au total et à `seen`. Il ne compte aucun autre
 * complément de la revue, et aucun ne le compte (§ 2.3).
 */
function withGesture<T extends DeliveryNoteSource>(
  input: DeliveredReviewInput<T>,
  outcome: DeliveredReviewOutcome<T>,
): DeliveredReviewOutcome<T> {
  const prepared = input.gestureSupplement ?? null;
  if (prepared === null) {
    return outcome;
  }
  const gesture = gestureSupplementOutcomeOf(prepared.origin, prepared.draft);
  return {
    ...outcome,
    gestureSupplement: gesture,
    totalAfterCents: outcome.totalAfterCents + gesture.seen.totalCents,
    seen: { ...outcome.seen, gestureSupplement: gesture.seen },
  };
}

function seenOfCorrection(
  correction: DeliveredCorrectionOutcome<DeliveryNoteSource>,
): DeliveredCorrectionSeen {
  return {
    billableBeforeCents: correction.billableBeforeCents,
    billableAfterCents: correction.billableAfterCents,
  };
}

/** `seen` vu par l'auteur, et celui d'aujourd'hui : les mêmes, partie par partie ? */
export function sameDeliveredReviewSeen(
  actual: DeliveredReviewSeen,
  seen: DeliveredReviewSeen,
): boolean {
  return (
    sameOrBothNull(actual.correction, seen.correction, sameDeliveredSeen) &&
    sameOrBothNull(actual.supplement, seen.supplement, sameSupplementSeen) &&
    sameOrBothNull(actual.extrasSupplement, seen.extrasSupplement, sameSupplementSeen) &&
    sameOrBothNull(actual.gestureSupplement, seen.gestureSupplement, sameSupplementSeen) &&
    actual.ceilingCents === seen.ceilingCents &&
    actual.replacementPricing === seen.replacementPricing
  );
}

function sameOrBothNull<V>(a: V | null, b: V | null, same: (x: V, y: V) => boolean): boolean {
  return a === null || b === null ? a === b : same(a, b);
}
