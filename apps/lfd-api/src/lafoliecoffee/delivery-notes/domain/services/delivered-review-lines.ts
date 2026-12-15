import type { DeliveredReviewPricing, SubstitutionPricing } from "@lfd/contracts";
import type { SaleUnit } from "@lfd/money";

import type { DepartingQuantity } from "../../../orders/domain/entities/shortfall-decision.js";
import type { DeliveryNote, DeliveryNoteSource } from "../entities/delivery-note.js";
import { DeliveredReviewInputInvalidError } from "../errors/delivered-review-errors.js";
import { SubstitutionRefusedError } from "../errors/substitution-errors.js";
import { deliveredQuantitiesOf } from "./delivered-correction-outcome.js";
import {
  ensureGesturesFit,
  gesturedQuantitiesOf,
  gesturesOf,
  type ReviewGesture,
  type SaidGesture,
} from "./delivered-review-gestures.js";
import { reviewPricingOf, takenBackOf } from "./delivered-review-replacements.js";
import type { SubstitutedLine } from "./substitution-lines.js";

export { gesturesOf } from "./delivered-review-gestures.js";
export {
  ceiledOf,
  ceilingBaselineOf,
  freedOf,
  keptOf,
  pricingOfReplacement,
  substitutedOf,
  takenBackOf,
} from "./delivered-review-replacements.js";

/**
 * **Les écarts d'une revue du bon remis, en pur** (`plan-revoir-le-bon-remis.md`,
 * § 2.7) : d'abord le livré corrigé, puis les remplacements mesurés sur le bon
 * DÉJÀ corrigé. Ce que ces fonctions jugent ne dépend que de la saisie, de la
 * commande et du bon remis.
 */

/** Le livré dit d'un article : ce qui est vraiment parti. */
export interface ReviewCorrection {
  readonly sku: string;
  readonly delivered: number;
}

/**
 * Un remplacement : l'article remplacé sur le bon corrigé, et son remplaçant.
 * `originalKept` faux, l'article est REPRIS et le bon le perd ; vrai, il est
 * LAISSÉ au client et le bon le garde (§ 2.11).
 */
export interface ReviewReplacement {
  readonly replaced: { readonly sku: string; readonly quantity: number };
  readonly originalKept: boolean;
  /** Le prix de CE remplacement ; `null` : celui de la revue (`replacementPricing`). */
  readonly pricing: SubstitutionPricing | null;
  readonly replacement: {
    readonly sku: string;
    readonly quantity: number;
    readonly saleUnit: SaleUnit;
  };
}

/** Un article parti en plus. */
export interface ReviewExtra {
  readonly sku: string;
  readonly quantity: number;
  readonly saleUnit: SaleUnit;
}

/**
 * La revue saisie, résolue : chaque remplacement repris porte ses manquants
 * DÉDUITS (`resolvedReviewOf`), et le livré « avant remplacement » qui les
 * couvre. C'est ce que le bon et le complément en font.
 */
export interface DeliveredReviewRequest {
  readonly corrections: readonly ReviewCorrection[];
  readonly replacements: readonly ReviewReplacement[];
  readonly extras: readonly ReviewExtra[];
  /** Les gestes commerciaux, jugés (`reviewGesturesOf`) ; absent : aucun (`gesturesOf`). */
  readonly gestures?: readonly ReviewGesture[] | undefined;
  readonly replacementPricing: DeliveredReviewPricing | null;
}

/**
 * Un remplacement tel que l'équipe le dit : la quantité remplacée d'un repris
 * se déduit du livré (`null` : à déduire) ; celle d'un laissé se dit.
 */
export interface SaidReplacement extends Omit<ReviewReplacement, "replaced"> {
  readonly replaced: { readonly sku: string; readonly quantity: number | null };
}

/** La revue telle que l'équipe la dit, avant que les manquants soient déduits. */
export interface DeliveredReviewSaid extends Omit<
  DeliveredReviewRequest,
  "replacements" | "gestures"
> {
  readonly replacements: readonly SaidReplacement[];
  /** Absent : aucun geste. */
  readonly gestures?: readonly SaidGesture[] | undefined;
}

/**
 * La saisie se tient avant tout calcul : au moins un écart, un prix des
 * remplaçants si et seulement s'il y a un remplacement, un article corrigé
 * une fois, un article en plus une fois — et jamais un article déjà corrigé,
 * remplacé ou remplaçant.
 *
 * @throws {DeliveredReviewInputInvalidError}
 */
export function ensureReviewInputHolds(
  reference: string,
  // Dite ou résolue : seuls les nombres d'écarts des gestes comptent ici.
  request: Omit<DeliveredReviewSaid, "gestures"> & {
    readonly gestures?: readonly unknown[] | undefined;
  },
): SubstitutionPricing | null {
  const { corrections, replacements, extras } = request;
  const gestures = request.gestures ?? [];
  const refuse = (problem: ConstructorParameters<typeof DeliveredReviewInputInvalidError>[1]) => {
    throw new DeliveredReviewInputInvalidError(reference, problem);
  };
  if (corrections.length + replacements.length + extras.length + gestures.length === 0) {
    refuse({ kind: "nothing_to_review" });
  }
  const pricing = reviewPricingOf(reference, request);
  const twice = firstTwiceOf(corrections.map((line) => line.sku));
  if (twice !== undefined) {
    refuse({ kind: "corrected_twice", sku: twice });
  }
  const extraTwice = firstTwiceOf(extras.map((line) => line.sku));
  if (extraTwice !== undefined) {
    refuse({ kind: "extra_twice", sku: extraTwice });
  }
  const altered = new Set([
    ...corrections.map((line) => line.sku),
    ...replacements.map((line) => line.replaced.sku),
  ]);
  const replacing = new Set(replacements.map((line) => line.replacement.sku));
  for (const { sku } of extras) {
    if (altered.has(sku)) {
      refuse({ kind: "extra_on_altered", sku });
    }
    if (replacing.has(sku)) {
      refuse({ kind: "extra_is_replacement", sku });
    }
  }
  return pricing;
}

function firstTwiceOf(skus: readonly string[]): string | undefined {
  return skus.find((sku, index) => skus.indexOf(sku) !== index);
}

/**
 * Le livré de la revue : le bon corrigé, le bon corrigé moins les remplacés
 * repris, et les remplacements repris jugés. Un remplacement laissé se juge
 * aussi, mais le bon le garde : il n'en sort aucune ligne.
 */
export interface ReviewDeparting {
  /** Le livré corrigé, chaque article de la commande une fois ; `null` : aucune correction. */
  readonly corrected: readonly DepartingQuantity[] | null;
  /**
   * Le livré final, remplacés repris retirés ; `null` : le bon ne change pas
   * (des articles en plus, des remplacements laissés).
   */
  readonly departing: readonly DepartingQuantity[] | null;
  readonly lines: readonly SubstitutedLine[];
}

/**
 * **Le livré, corrigé puis remplacé** : chaque article de la commande à la
 * quantité de son bon remis, remplacée par le livré dit ; puis chaque article
 * remplacé moins ce qui l'a été, mesuré sur ce livré corrigé. Le livré
 * corrigé se juge comme toute correction (`deliveredQuantitiesOf` : un
 * article de la commande, jamais au-delà du commandé).
 *
 * @throws {DeliveredInputInvalidError} un livré hors commande ou au-delà du commandé.
 * @throws {SubstitutionRefusedError} un remplacé — repris ou laissé — absent
 *   du bon, cité deux fois, ou en quantité plus grande que son livré corrigé.
 */
export function reviewDepartingOf(
  order: DeliveryNoteSource,
  note: DeliveryNote,
  request: Pick<DeliveredReviewRequest, "corrections" | "replacements" | "gestures">,
): ReviewDeparting {
  const gestures = gesturesOf(request);
  if (
    request.corrections.length === 0 &&
    request.replacements.length === 0 &&
    gestures.length === 0
  ) {
    return { corrected: null, departing: null, lines: [] };
  }
  const noteLines = note.toState().lines;
  const onNote = new Map<string, number>();
  for (const line of noteLines) {
    onNote.set(line.sku, (onNote.get(line.sku) ?? 0) + line.quantity);
  }
  const said = new Map(request.corrections.map((line) => [line.sku, line.delivered]));
  const skus = [...new Set(order.lines.map((ordered) => ordered.sku))];
  const correctedAll = deliveredQuantitiesOf(order, [
    ...skus.map((sku) => ({ sku, quantity: said.get(sku) ?? onNote.get(sku) ?? 0 })),
    // Un SKU corrigé hors commande : `deliveredQuantitiesOf` le refuse en le nommant.
    ...request.corrections
      .filter((line) => !skus.includes(line.sku))
      .map((line) => ({ sku: line.sku, quantity: line.delivered })),
  ]);
  const available = new Map(correctedAll.map((line) => [line.sku, line.quantity]));
  // Chaque remplacement se juge contre le livré corrigé, laissé ou repris ;
  // seuls les repris sont retirés du bon.
  const judged = request.replacements.map((replacement) => ({
    originalKept: replacement.originalKept,
    line: substitutedLineOf(
      order.orderNumber,
      noteLines,
      available,
      request.replacements,
      replacement,
    ),
  }));
  const lines = takenBackOf(judged).map(({ line }) => line);
  if (request.corrections.length === 0 && lines.length === 0 && gestures.length === 0) {
    return { corrected: null, departing: null, lines: [] };
  }
  const asked = new Map(lines.map((line) => [line.replaced.sku, line.replaced.quantity]));
  const remaining = new Map(
    correctedAll.map(({ sku, quantity }) => [sku, quantity - (asked.get(sku) ?? 0)]),
  );
  // Les articles d'un geste quittent le bon : le complément « geste » les porte.
  ensureGesturesFit(order.orderNumber, new Set(onNote.keys()), remaining, gestures);
  const gestured = gesturedQuantitiesOf(gestures);
  return {
    corrected: request.corrections.length === 0 ? null : correctedAll,
    departing: correctedAll.map(({ sku }) => ({
      sku,
      quantity: (remaining.get(sku) ?? 0) - (gestured.get(sku) ?? 0),
    })),
    lines,
  };
}

/** Une ligne de remplacement jugée contre le livré corrigé. */
function substitutedLineOf(
  reference: string,
  noteLines: ReturnType<DeliveryNote["toState"]>["lines"],
  available: ReadonlyMap<string, number>,
  all: readonly ReviewReplacement[],
  { replaced: request, replacement }: ReviewReplacement,
): SubstitutedLine {
  const line = noteLines.find((candidate) => candidate.sku === request.sku);
  const cited = all.filter((other) => other.replaced.sku === request.sku).length;
  const corrected = available.get(request.sku) ?? 0;
  if (line === undefined || cited > 1 || corrected < request.quantity) {
    throw new SubstitutionRefusedError(reference, {
      kind: "replaced_not_on_note",
      sku: line?.productName ?? request.sku,
      onNote: corrected,
      asked: request.quantity,
      cited,
    });
  }
  return {
    replaced: {
      sku: line.sku,
      productName: line.productName,
      quantity: request.quantity,
      saleUnit: line.saleUnit,
      vatRate: line.vatRate,
    },
    replacementSku: replacement.sku,
  };
}
