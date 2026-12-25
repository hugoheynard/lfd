import type { SubstitutionPricing } from "@lfd/contracts";

import type { FrozenBasketDiscount } from "../../../orders/domain/services/frozen-basket-discounts.js";
import {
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
import {
  sameGesturesSeen,
  type MovedGestureOrderSeen,
  type ReviewGesturesSeen,
} from "./review-gestures-seen.js";
import { ceiledOf, freedOf, keptOf, type DeliveredReviewSaid } from "./delivered-review-lines.js";
import { withOfferedReplacements } from "./offered-replacements.js";
import type { ReplacedArticle, SubstitutedLine } from "./substitution-lines.js";
import { substitutionOutcomeOf, type SubstitutionSupplement } from "./substitution-outcome.js";

/**
 * **Ce que l'auteur a vu d'une revue du bon remis** : les deux totaux du bon
 * (`null` : le bon ne change pas), ceux du complément (`null` : aucun), la
 * remise de plafond (HT), le prix des remplaçants, les gestes du bon avant et
 * après, et les compléments ramenés : deux répartitions de même total ne se
 * confondent pas.
 */
export interface DeliveredReviewSeen extends ReviewGesturesSeen {
  readonly correction: DeliveredCorrectionSeen | null;
  readonly supplement: SupplementSeen | null;
  /**
   * Le second complément — les articles en plus, à part des remplaçants
   * ramenés au prix d'origine ; `null` : un seul complément, ou aucun.
   */
  readonly extrasSupplement: SupplementSeen | null;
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
  /**
   * Les remplacements que `lines` ne porte pas — laissés, ou repris au prix du
   * remplaçant : leur part offerte se met à part comme celle des autres. Absent : aucun.
   */
  readonly beside?: readonly SubstitutedLine[];
  /** Le complément préparé : remplaçants et articles en plus ; `null` : aucun. */
  readonly supplement: SubstitutionSupplement | null;
  /** Le second complément, les articles en plus seuls (`splitsSupplements`) ; `null` sinon. */
  readonly extrasSupplement: SubstitutionSupplement | null;
  readonly replacementPricing: SubstitutionPricing | null;
  /** Les remises de panier figées de la commande, dans l'ordre d'application. */
  readonly discounts: readonly FrozenBasketDiscount[];
  /**
   * Le bon corrigé et remplacé SANS ses gestes commerciaux, quand il en porte :
   * l'état « après » de la cible au prix d'origine. Absent : le bon n'en porte
   * pas, et c'est celui de `correction`.
   */
  readonly withoutGestures?: Pick<DeliveryNoteState, "lines" | "terms">;
  /** Les gestes du bon avant et après, et les compléments ramenés ; absent : aucun. */
  readonly gestures?: ReviewGesturesSeen;
}

/** L'issue : le bon corrigé, le complément composé, ce que le client paie avant et après. */
export interface DeliveredReviewOutcome<T extends DeliveryNoteSource> {
  readonly correction: DeliveredCorrectionOutcome<T> | null;
  readonly supplement: SupplementOutcome | null;
  /** Le second complément composé ; `null` : un seul, ou aucun. */
  readonly extrasSupplement: SupplementOutcome | null;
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
  said: DeliveredReviewInput<T>,
): DeliveredReviewOutcome<T> {
  const input = withOfferedBeside(said);
  const { correction, supplement, corrected } = input;
  if (input.lines.length > 0) {
    if (correction === null || supplement === null || corrected === null) {
      throw new DeliveredReviewCompositionError(input.reference);
    }
    return withGestures(
      input,
      withExtras(input, replacedOutcomeOf(input, correction, supplement, corrected)),
    );
  }
  const composed =
    supplement === null ? null : supplementOutcomeOf(supplement.origin, supplement.draft);
  const afterNote = correction?.billableAfterCents ?? input.billableBeforeCents;
  return withGestures(input, {
    correction,
    supplement: composed,
    extrasSupplement: null,
    replaced: [],
    ceilingCents: 0,
    totalBeforeCents: input.billableBeforeCents,
    totalAfterCents: afterNote + (composed?.seen.totalCents ?? 0),
    seen: {
      correction: correction === null ? null : seenOfCorrection(correction),
      supplement: composed?.seen ?? null,
      extrasSupplement: null,
      ceilingCents: 0,
      // Des remplacements tous laissés au client : le prix choisi, sans plafond.
      replacementPricing: input.replacementPricing,
    },
  });
}

/** Les deux compléments, la part offerte des remplacements de `beside` mise à part. */
function withOfferedBeside<T extends DeliveryNoteSource>(
  input: DeliveredReviewInput<T>,
): DeliveredReviewInput<T> {
  const beside = input.beside ?? [];
  const setAside = (supplement: SubstitutionSupplement | null) =>
    supplement === null ? null : withOfferedReplacements(input.reference, beside, supplement);
  return beside.length === 0
    ? input
    : {
        ...input,
        supplement: setAside(input.supplement),
        extrasSupplement: setAside(input.extrasSupplement),
      };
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
    ...(input.withoutGestures === undefined ? {} : { after: input.withoutGestures }),
  });
  return {
    correction,
    supplement: outcome.supplement,
    extrasSupplement: null,
    replaced: outcome.replaced,
    ceilingCents: outcome.ceilingCents,
    totalBeforeCents: input.billableBeforeCents,
    totalAfterCents: outcome.totalAfterCents,
    seen: {
      correction: seenOfCorrection(correction),
      supplement: outcome.supplement.seen,
      extrasSupplement: null,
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
 * Les gestes du bon entrent dans `seen` ; leur effet est déjà dans le bon
 * corrigé. Un complément ramené comptait AVANT : ce que le client payait est le
 * bon et lui, ce qu'il paiera est le bon seul.
 */
function withGestures<T extends DeliveryNoteSource>(
  input: DeliveredReviewInput<T>,
  outcome: DeliveredReviewOutcome<T>,
): DeliveredReviewOutcome<T> {
  const { gestures } = input;
  if (gestures === undefined) {
    return outcome;
  }
  return {
    ...outcome,
    totalBeforeCents: outcome.totalBeforeCents + movedTotalOf(gestures.movedGestureOrders),
    seen: { ...outcome.seen, ...gestures },
  };
}

function movedTotalOf(moved: readonly MovedGestureOrderSeen[] = []): number {
  return moved.reduce((sum, order) => sum + order.totalCents, 0);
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
    sameGesturesSeen(actual, seen) &&
    actual.ceilingCents === seen.ceilingCents &&
    actual.replacementPricing === seen.replacementPricing
  );
}

function sameOrBothNull<V>(a: V | null, b: V | null, same: (x: V, y: V) => boolean): boolean {
  return a === null || b === null ? a === b : same(a, b);
}
