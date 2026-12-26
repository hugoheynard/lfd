import { compareExact, fromCents, roundToCents } from "@lfd/money";

import type { DepartingQuantity } from "../../../orders/domain/entities/shortfall-decision.js";
import type { OrderLinePriceLimit } from "../../../orders/domain/ports/order-line-price-limits.reader.js";
import type { DepartingGesture } from "../../../orders/domain/value-objects/departing-gesture.js";
import {
  GestureBelowPriceLimitError,
  GesturePriceAlreadyZeroError,
  GesturePriceNotLowerError,
  InvalidGestureError,
} from "../../../pricing/domain/errors/gesture-errors.js";
import { applyOneOffGesture, type OneOffGesture } from "../../../pricing/domain/one-off-gesture.js";
import type { DeliveryNoteSource } from "../entities/delivery-note.js";
import { DeliveredReviewInputInvalidError } from "../errors/delivered-review-errors.js";
import {
  NoteGesturePriceRefusedError,
  NoteGestureValueInvalidError,
  type GesturedArticleSaid,
  type NoteGesturePriceProblem,
} from "../errors/note-gesture-errors.js";
import { gesturedBySku, wordingOf } from "./departing-gestures.js";
import { paidIn } from "./offered-share.js";

/**
 * **Les gestes commerciaux d'une revue du bon remis, en pur**
 * (`le-geste-commercial.md`, §§ 2.2 à 2.4). Un geste change le prix de N
 * articles partis, jamais leur quantité. La base est le prix de la ligne de
 * commande, la limite celle que la vente y a figée : rien n'est retarifé.
 */

/** Un geste tel que l'équipe le dit, ou tel que le bon le porte, sans ses prix. */
export interface SaidGesture {
  readonly sku: string;
  readonly quantity: number;
  readonly mode: DepartingGesture["mode"];
  /** Points de base d'un `percent`, millicentimes d'un `unit_price` ; `null` pour `offered`. */
  readonly value: number | null;
  readonly reasonCode: string;
  readonly reasonNote: string;
}

const OTHER_REASON = "other";

/** Le même geste, quantité mise à part : article, forme, valeur, motif et son texte. */
function gestureKeyOf(gesture: Omit<SaidGesture, "quantity">): string {
  const { sku, mode, value, reasonCode, reasonNote } = gesture;
  return JSON.stringify([sku, mode, value, reasonCode, reasonNote.trim()]);
}

/**
 * Les deux listes disent-elles le même état ? L'ordre n'en est pas un : rouvrir
 * la revue et renvoyer ce qu'elle montre ne touche pas le bon. Le texte libre
 * du motif compte, lui.
 */
export function sameGestures(left: readonly SaidGesture[], right: readonly SaidGesture[]): boolean {
  const keysOf = (gestures: readonly SaidGesture[]) =>
    gestures.map((one) => `${gestureKeyOf(one)}×${String(one.quantity)}`).sort();
  const expected = keysOf(right);
  return (
    left.length === right.length && keysOf(left).every((key, index) => key === expected[index])
  );
}

/** Les gestes de `moved` ajoutés à ceux de `kept` : deux gestes identiques n'en font qu'un. */
export function mergedGesturesOf(
  kept: readonly SaidGesture[],
  moved: readonly SaidGesture[],
): readonly SaidGesture[] {
  const merged = new Map<string, SaidGesture>();
  for (const gesture of [...kept, ...moved]) {
    const key = gestureKeyOf(gesture);
    const known = merged.get(key);
    merged.set(
      key,
      known === undefined ? gesture : { ...known, quantity: known.quantity + gesture.quantity },
    );
  }
  return [...merged.values()];
}

/**
 * **Les gestes dits, au prix figé de leur ligne de commande** — dans l'ordre de
 * la saisie, qui est celui de leurs lignes sur le bon. Leur somme, leur nombre
 * et leurs doublons sont l'invariant du bon (`ensureGesturesHold`) ; ici, la
 * forme de chacun, et son prix.
 *
 * @throws {DeliveredReviewInputInvalidError} un article hors du bon, une valeur
 *   qui ne va pas avec la forme, « Autre » sans texte.
 * @throws {NoteGesturePriceRefusedError} la limite de prix l'interdit, ou n'est
 *   pas connue ; le geste ne baisse rien.
 * @throws {NoteGestureValueInvalidError} un pourcentage hors bornes.
 */
export function noteGesturesOf(
  order: Pick<DeliveryNoteSource, "orderNumber" | "lines">,
  said: readonly SaidGesture[],
  limits: ReadonlyMap<string, OrderLinePriceLimit>,
): readonly DepartingGesture[] {
  const { nameOf } = wordingOf(order);
  const refuse = (problem: ConstructorParameters<typeof DeliveredReviewInputInvalidError>[1]) =>
    new DeliveredReviewInputInvalidError(order.orderNumber, problem);
  return said.map((gesture, index) => {
    const sku = nameOf(gesture.sku);
    const line = order.lines.find((one) => one.sku === gesture.sku);
    if (line === undefined) {
      throw refuse({ kind: "gesture_not_on_note", sku });
    }
    const asked = oneOffOf(gesture);
    if (asked === null) {
      throw refuse({ kind: "gesture_value_mismatch", sku });
    }
    if (gesture.reasonCode === OTHER_REASON && gesture.reasonNote.trim() === "") {
      throw refuse({ kind: "gesture_reason_missing", sku });
    }
    const article = {
      reference: order.orderNumber,
      article: sku,
      per: line.saleUnit === "weight" ? "le kilo" : "l'unité",
    };
    const chain = line.unitPriceMillicents;
    return {
      rank: index + 1,
      sku: gesture.sku,
      quantity: gesture.quantity,
      mode: gesture.mode,
      value: gesture.value,
      reasonCode: gesture.reasonCode,
      reasonNote: gesture.reasonNote.trim(),
      chainUnitMillicents: chain,
      unitPriceMillicents: gesturedPriceOf(article, asked, chain, limits.get(gesture.sku)),
    };
  });
}

/** Le geste que la fonction du prix lit ; `null` si la valeur ne va pas avec la forme. */
function oneOffOf({ mode, value }: SaidGesture): OneOffGesture | null {
  if (mode === "offered") {
    return value === null ? { mode } : null;
  }
  return value === null ? null : { mode, value };
}

function gesturedPriceOf(
  article: GesturedArticleSaid,
  gesture: OneOffGesture,
  chain: number,
  limit: OrderLinePriceLimit | undefined,
): number {
  const refuse = (problem: NoteGesturePriceProblem) =>
    new NoteGesturePriceRefusedError(article, problem);
  if (limit?.kind !== "known") {
    throw refuse({ kind: "price_limit_unknown" });
  }
  const lowest = limit.lowestUnitMillicents === null ? null : fromCents(limit.lowestUnitMillicents);
  if (chain > 0 && lowest !== null && compareExact(fromCents(chain), lowest) <= 0) {
    throw refuse({ kind: "at_price_limit", unitMillicents: chain });
  }
  try {
    return roundToCents(applyOneOffGesture(gesture, fromCents(chain), lowest, chain));
  } catch (refusal) {
    throw namedRefusalOf(article, refusal, chain) ?? refusal;
  }
}

/** Les refus de la fonction du prix, dits pour CET article ; `null` : une autre erreur. */
function namedRefusalOf(
  article: GesturedArticleSaid,
  refusal: unknown,
  chain: number,
): Error | null {
  if (refusal instanceof GestureBelowPriceLimitError) {
    // Moins d'un centième de pour cent de marge : « au plus 0 % » ne dirait rien.
    return new NoteGesturePriceRefusedError(
      article,
      refusal.maxDiscountBp === 0
        ? { kind: "at_price_limit", unitMillicents: chain }
        : {
            kind: "below_price_limit",
            maxDiscountBp: refusal.maxDiscountBp,
            minUnitMillicents: refusal.minUnitMillicents,
          },
    );
  }
  if (refusal instanceof GesturePriceNotLowerError) {
    return new NoteGesturePriceRefusedError(article, {
      kind: "price_not_lower",
      unitMillicents: chain,
    });
  }
  if (refusal instanceof GesturePriceAlreadyZeroError) {
    return new NoteGesturePriceRefusedError(article, { kind: "price_already_zero" });
  }
  return refusal instanceof InvalidGestureError
    ? new NoteGestureValueInvalidError(article, refusal.reason)
    : null;
}

/**
 * Les gestes dits tiennent dans ce qui reste parti après la revue — le livré
 * corrigé, moins les remplacés repris. Un original laissé au client reste
 * parti, et se donne comme les autres. Une pièce offerte par une offre cadeau ne porte
 * pas de geste.
 *
 * @throws {DeliveredReviewInputInvalidError} plus d'articles que ce qui reste parti.
 */
export function ensureGesturesFit(
  order: Pick<DeliveryNoteSource, "orderNumber" | "lines">,
  departing: readonly DepartingQuantity[],
  gestures: readonly Pick<SaidGesture, "sku" | "quantity">[],
): void {
  const { nameOf, quantityOf } = wordingOf(order);
  const left = new Map(departing.map((line) => [line.sku, paidIn(line)]));
  for (const [sku, quantity] of gesturedBySku(gestures)) {
    const delivered = left.get(sku) ?? 0;
    if (quantity > delivered) {
      throw new DeliveredReviewInputInvalidError(order.orderNumber, {
        kind: "gesture_more_than_delivered",
        sku: nameOf(sku),
        said: quantityOf(sku, quantity),
        delivered: quantityOf(sku, delivered),
      });
    }
  }
}
