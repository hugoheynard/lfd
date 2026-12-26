import type { DeliveredReviewPricing, SubstitutionPricing } from "@lfd/contracts";
import type { SaleUnit } from "@lfd/money";

import type { DepartingQuantity } from "../../../orders/domain/entities/shortfall-decision.js";
import type { DeliveryNote, DeliveryNoteSource } from "../entities/delivery-note.js";
import { DeliveredReviewInputInvalidError } from "../errors/delivered-review-errors.js";
import { SubstitutionRefusedError } from "../errors/substitution-errors.js";
import { deliveredQuantitiesOf } from "./delivered-correction-outcome.js";
import type { SaidGesture } from "./delivered-review-gestures.js";
import { keptOf, reviewPricingOf, takenBackOf } from "./delivered-review-replacements.js";
import { replacedOfferedOf, sharedOnNote, takenFrom } from "./offered-share.js";
import type { SubstitutedLine } from "./substitution-lines.js";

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
export interface DeliveredReviewSaid extends Omit<DeliveredReviewRequest, "replacements"> {
  readonly replacements: readonly SaidReplacement[];
  /**
   * L'état voulu des gestes du bon, EN ENTIER. Absent : ceux en place restent ;
   * `[]` : tous se retirent. Les deux ne se confondent jamais.
   */
  readonly noteGestures?: readonly SaidGesture[] | undefined;
  /** Les compléments « geste commercial » à ramener sur ce bon ; absent ou vide : aucun. */
  readonly movedGestureOrders?: readonly string[] | undefined;
}

/** Une revue touche-t-elle aux gestes du bon, ou à leurs compléments ? */
export function saysGestures(
  review: Pick<DeliveredReviewSaid, "noteGestures" | "movedGestureOrders">,
): boolean {
  return review.noteGestures !== undefined || (review.movedGestureOrders ?? []).length > 0;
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
  request: DeliveredReviewSaid,
): SubstitutionPricing | null {
  const { corrections, replacements, extras } = request;
  const refuse = (problem: ConstructorParameters<typeof DeliveredReviewInputInvalidError>[1]) => {
    throw new DeliveredReviewInputInvalidError(reference, problem);
  };
  // Un état de gestes dit, même vide, peut être un écart : seul le bon le sait.
  if (corrections.length + replacements.length + extras.length === 0 && !saysGestures(request)) {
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
   * Le livré final, remplacés repris retirés ; `null` : ses quantités ne
   * changent pas (des articles en plus, des remplacements laissés).
   */
  readonly departing: readonly DepartingQuantity[] | null;
  readonly lines: readonly SubstitutedLine[];
  /** Les remplacements laissés, jugés : le bon les garde, leur part offerte se lit ici. */
  readonly kept: readonly SubstitutedLine[];
}

/** Ce que le bon dit livré, article par article, articles ramenés compris. */
export function deliveredOnNoteOf(
  note: DeliveryNote,
  broughtBack: readonly DepartingQuantity[] = [],
): ReadonlyMap<string, number> {
  const onNote = new Map<string, number>();
  for (const line of [...note.toState().lines, ...broughtBack]) {
    onNote.set(line.sku, (onNote.get(line.sku) ?? 0) + line.quantity);
  }
  return onNote;
}

/**
 * **Le livré, corrigé puis remplacé** : chaque article de la commande à la
 * quantité de son bon remis, remplacée par le livré dit ; puis chaque article
 * remplacé moins ce qui l'a été, mesuré sur ce livré corrigé. Le livré
 * corrigé se juge comme toute correction (`deliveredQuantitiesOf` : un
 * article de la commande, jamais au-delà du commandé).
 *
 * `broughtBack` : les articles des compléments « geste commercial » ramenés.
 * Ils reviennent au livré avant tout le reste ; un livré dit l'emporte.
 *
 * @throws {DeliveredInputInvalidError} un livré hors commande ou au-delà du commandé.
 * @throws {SubstitutionRefusedError} un remplacé — repris ou laissé — absent
 *   du bon, cité deux fois, ou en quantité plus grande que son livré corrigé.
 */
export function reviewDepartingOf(
  order: DeliveryNoteSource,
  note: DeliveryNote,
  request: Pick<DeliveredReviewRequest, "corrections" | "replacements">,
  broughtBack: readonly DepartingQuantity[] = [],
): ReviewDeparting {
  const corrects = request.corrections.length > 0 || broughtBack.length > 0;
  if (!corrects && request.replacements.length === 0) {
    return { corrected: null, departing: null, lines: [], kept: [] };
  }
  const noteLines = note.toState().lines;
  const onNote = deliveredOnNoteOf(note, broughtBack);
  const sharedOn = (sku: string, quantity: number) =>
    sharedOnNote(order.lines, noteLines, [{ sku, quantity }]);
  const said = new Map(request.corrections.map((line) => [line.sku, line.delivered]));
  const skus = [...new Set(order.lines.map((ordered) => ordered.sku))];
  const correctedAll = deliveredQuantitiesOf(order, [
    ...skus.flatMap((sku) => sharedOn(sku, said.get(sku) ?? onNote.get(sku) ?? 0)),
    // Un SKU corrigé hors commande : `deliveredQuantitiesOf` le refuse en le nommant.
    ...request.corrections
      .filter((line) => !skus.includes(line.sku))
      .map((line) => ({ sku: line.sku, quantity: line.delivered })),
  ]);
  const available = new Map(correctedAll.map((line) => [line.sku, line]));
  // Chaque remplacement se juge contre le livré corrigé, laissé ou repris ;
  // seuls les repris sont retirés du bon.
  const judged = request.replacements.map((replacement) => ({
    originalKept: replacement.originalKept,
    line: substitutedLineOf(order, noteLines, available, request.replacements, replacement),
  }));
  const lines = takenBackOf(judged).map(({ line }) => line);
  const kept = keptOf(judged).map(({ line }) => line);
  if (!corrects && lines.length === 0) {
    return { corrected: null, departing: null, lines: [], kept };
  }
  const asked = new Map(lines.map((line) => [line.replaced.sku, line.replaced.quantity]));
  return {
    corrected: corrects ? correctedAll : null,
    // Les payées d'abord, puis les offertes.
    departing: correctedAll.map((line) => takenFrom(line, asked.get(line.sku) ?? 0)),
    lines,
    kept,
  };
}

/** Une ligne de remplacement jugée contre le livré corrigé. */
function substitutedLineOf(
  order: Pick<DeliveryNoteSource, "orderNumber" | "lines">,
  noteLines: ReturnType<DeliveryNote["toState"]>["lines"],
  available: ReadonlyMap<string, DepartingQuantity>,
  all: readonly ReviewReplacement[],
  { replaced: request, replacement }: ReviewReplacement,
): SubstitutedLine {
  const line = noteLines.find((candidate) => candidate.sku === request.sku);
  const cited = all.filter((other) => other.replaced.sku === request.sku).length;
  const delivered = available.get(request.sku) ?? { sku: request.sku, quantity: 0 };
  const corrected = delivered.quantity;
  if (line === undefined || cited > 1 || corrected < request.quantity) {
    throw new SubstitutionRefusedError(order.orderNumber, {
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
      ...replacedOfferedOf(order.lines, delivered, request.quantity),
    },
    replacementSku: replacement.sku,
  };
}
