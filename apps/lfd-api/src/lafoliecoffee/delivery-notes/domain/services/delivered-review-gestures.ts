import type { LineGesture } from "../../../orders/domain/services/price-line.js";
import { DeliveredReviewInputInvalidError } from "../errors/delivered-review-errors.js";

/**
 * **Les gestes commerciaux d'une revue du bon remis, en pur**
 * (`plan-geste-commercial.md`, §§ 2.3 et 3). Un geste vise une ligne partie
 * du bon : ses N articles quittent le bon d'origine (Q → Q − N, prix
 * inchangé) et entrent dans le complément « geste », au prix de la commande
 * puis réduits. N ne dépasse jamais ce qui reste parti après la revue — le
 * livré corrigé, moins les remplacés repris ; un original laissé au client
 * reste parti, et se donne donc comme les autres (§ 9).
 */

/** Un geste tel que l'équipe le dit : la valeur et le motif ne sont pas encore jugés. */
export interface SaidGesture {
  readonly sku: string;
  readonly quantity: number;
  readonly mode: LineGesture["mode"];
  /** Points de base d'un `percent`, millicentimes d'un `unit_price` ; `null` pour `offered`. */
  readonly value: number | null;
  readonly reasonCode: string;
  readonly reasonNote: string;
}

/** Un geste jugé : la ligne, le nombre d'articles, et le geste que la chaîne du prix lit. */
export interface ReviewGesture {
  readonly sku: string;
  readonly quantity: number;
  readonly gesture: LineGesture;
}

const OTHER_REASON = "other";

/**
 * La forme de chaque geste : un seul par article, jamais sur un article en
 * plus, une valeur pour un pourcentage ou un prix et aucune pour « offert »,
 * un texte pour le motif « Autre ». Le pourcentage borné et le prix positif
 * sont jugés par la chaîne du prix (`applyOneOffGesture`).
 *
 * @throws {DeliveredReviewInputInvalidError}
 */
export function reviewGesturesOf(
  reference: string,
  said: readonly SaidGesture[],
  extraSkus: readonly string[],
): readonly ReviewGesture[] {
  const refuse = (problem: ConstructorParameters<typeof DeliveredReviewInputInvalidError>[1]) =>
    new DeliveredReviewInputInvalidError(reference, problem);
  const seen = new Set<string>();
  return said.map((line) => {
    if (seen.has(line.sku)) {
      throw refuse({ kind: "gesture_twice", sku: line.sku });
    }
    seen.add(line.sku);
    if (extraSkus.includes(line.sku)) {
      throw refuse({ kind: "gesture_on_extra", sku: line.sku });
    }
    if (line.reasonCode === OTHER_REASON && line.reasonNote.trim() === "") {
      throw refuse({ kind: "gesture_reason_missing", sku: line.sku });
    }
    return { sku: line.sku, quantity: line.quantity, gesture: lineGestureOf(reference, line) };
  });
}

function lineGestureOf(reference: string, line: SaidGesture): LineGesture {
  const { mode, value, reasonCode } = line;
  if (mode === "offered" && value === null) {
    return { mode, reasonCode };
  }
  if (mode !== "offered" && value !== null) {
    return { mode, value, reasonCode };
  }
  throw new DeliveredReviewInputInvalidError(reference, {
    kind: "gesture_value_mismatch",
    sku: line.sku,
  });
}

/** Par article, les articles que les gestes retirent du bon. */
export function gesturedQuantitiesOf(
  gestures: readonly Pick<ReviewGesture, "sku" | "quantity">[],
): ReadonlyMap<string, number> {
  return new Map(gestures.map((line) => [line.sku, line.quantity]));
}

/**
 * Chaque geste tient dans ce qui reste parti de sa ligne après la revue :
 * `remaining` est le livré corrigé moins les remplacés repris, par article.
 *
 * @throws {DeliveredReviewInputInvalidError} un article absent du bon, ou plus
 *   d'articles que ce qui reste parti.
 */
export function ensureGesturesFit(
  reference: string,
  onNote: ReadonlySet<string>,
  remaining: ReadonlyMap<string, number>,
  gestures: readonly Pick<ReviewGesture, "sku" | "quantity">[],
): void {
  for (const { sku, quantity } of gestures) {
    if (!onNote.has(sku)) {
      throw new DeliveredReviewInputInvalidError(reference, { kind: "gesture_not_on_note", sku });
    }
    const delivered = remaining.get(sku) ?? 0;
    if (quantity > delivered) {
      throw new DeliveredReviewInputInvalidError(reference, {
        kind: "gesture_more_than_delivered",
        sku,
        said: quantity,
        delivered,
      });
    }
  }
}

/** Les gestes d'une revue, dite ou résolue ; une revue d'avant eux n'en porte pas. */
export function gesturesOf<G>(review: {
  readonly gestures?: readonly G[] | undefined;
}): readonly G[] {
  return review.gestures ?? [];
}
