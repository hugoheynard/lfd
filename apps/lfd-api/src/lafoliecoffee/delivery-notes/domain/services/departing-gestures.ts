import type { DepartingQuantity } from "../../../orders/domain/entities/shortfall-decision.js";
import { saleQuantityText } from "../../../orders/domain/services/order-sheet-pdf-format.js";
import type { DepartingGesture } from "../../../orders/domain/value-objects/departing-gesture.js";
import { paidIn } from "./offered-share.js";
import type { DeliveryNoteSource } from "../entities/delivery-note.js";
import {
  DeliveredBelowGesturesError,
  DepartingGestureInvalidError,
  type DepartingGestureProblem,
} from "../errors/departing-gesture-errors.js";

/** Au plus cinq gestes par article : au-delà, le bon ne se lit plus. */
export const MAX_GESTURES_PER_ARTICLE = 5;

/** Le motif « Autre » : son texte EST le motif. */
const OTHER_REASON = "other";

/** Comment une phrase de refus nomme un article et une quantité. */
export interface ArticleWording {
  readonly nameOf: (sku: string) => string;
  readonly quantityOf: (sku: string, quantity: number) => string;
}

/** Sans la commande sous la main : le SKU et le nombre. */
const PLAIN: ArticleWording = {
  nameOf: (sku) => sku,
  quantityOf: (_sku, quantity) => String(quantity),
};

/** Les mots de la commande : le nom de l'article, et « 1,2 kg » au poids. */
export function wordingOf(order: Pick<DeliveryNoteSource, "lines">): ArticleWording {
  const lineOf = (sku: string) => order.lines.find((line) => line.sku === sku);
  return {
    nameOf: (sku) => lineOf(sku)?.productName ?? sku,
    quantityOf: (sku, quantity) => saleQuantityText(quantity, lineOf(sku)?.saleUnit ?? "piece"),
  };
}

/** Par article, les quantités que ces gestes portent. */
export function gesturedBySku(
  gestures: readonly Pick<DepartingGesture, "sku" | "quantity">[],
): ReadonlyMap<string, number> {
  const sums = new Map<string, number>();
  for (const { sku, quantity } of gestures) {
    sums.set(sku, (sums.get(sku) ?? 0) + quantity);
  }
  return sums;
}

/**
 * **L'invariant des gestes d'un bon** (`le-geste-commercial.md`, § 2.1) —
 * pur, une seule définition pour l'agrégat et pour l'aperçu : par article, la
 * somme des gestes ne dépasse pas le livré PAYÉ (`offered` exclu) ; au plus
 * {@link MAX_GESTURES_PER_ARTICLE} ; jamais deux fois le même (forme, valeur,
 * motif et son texte) ; chacun bien formé, à un prix plus bas que celui de la
 * commande.
 *
 * @throws {DepartingGestureInvalidError} @throws {DeliveredBelowGesturesError}
 */
export function ensureGesturesHold(
  reference: string,
  departing: readonly DepartingQuantity[],
  gestures: readonly DepartingGesture[],
  wording: ArticleWording = PLAIN,
): void {
  const ranks = new Set<number>();
  const said = new Set<string>();
  const counts = new Map<string, number>();
  for (const gesture of gestures) {
    const sku = wording.nameOf(gesture.sku);
    const refuse = (problem: DepartingGestureProblem) =>
      new DepartingGestureInvalidError(reference, problem);
    const malformed = malformedKindOf(gesture);
    if (malformed !== null) {
      throw refuse({ kind: malformed, sku });
    }
    if (ranks.has(gesture.rank)) {
      throw refuse({ kind: "rank_invalid", sku });
    }
    ranks.add(gesture.rank);
    const key = sameGestureKey(gesture);
    if (said.has(key)) {
      throw refuse({ kind: "said_twice", sku });
    }
    said.add(key);
    const count = (counts.get(gesture.sku) ?? 0) + 1;
    counts.set(gesture.sku, count);
    if (count > MAX_GESTURES_PER_ARTICLE) {
      throw refuse({ kind: "too_many", sku, max: MAX_GESTURES_PER_ARTICLE });
    }
  }
  const delivered = new Map(departing.map((line) => [line.sku, paidIn(line)]));
  for (const [sku, quantity] of gesturedBySku(gestures)) {
    const left = delivered.get(sku) ?? 0;
    if (quantity > left) {
      throw new DeliveredBelowGesturesError(reference, {
        article: wording.nameOf(sku),
        delivered: wording.quantityOf(sku, left),
        gestured: wording.quantityOf(sku, quantity),
      });
    }
  }
}

function sameGestureKey({ sku, mode, value, reasonCode, reasonNote }: DepartingGesture): string {
  return JSON.stringify([sku, mode, value, reasonCode, reasonNote.trim()]);
}

/** Ce qui cloche dans la forme d'un geste ; `null` s'il se tient. */
function malformedKindOf(
  gesture: DepartingGesture,
): Exclude<DepartingGestureProblem["kind"], "too_many" | "said_twice"> | null {
  const { rank, quantity, mode, value, chainUnitMillicents, unitPriceMillicents } = gesture;
  if (!Number.isSafeInteger(rank) || rank < 1) {
    return "rank_invalid";
  }
  if (!Number.isSafeInteger(quantity) || quantity < 1) {
    return "quantity_invalid";
  }
  const valued = value !== null && Number.isSafeInteger(value) && value >= 0;
  if (mode === "offered" ? value !== null || unitPriceMillicents !== 0 : !valued) {
    return "value_mismatch";
  }
  if (
    !Number.isSafeInteger(chainUnitMillicents) ||
    !Number.isSafeInteger(unitPriceMillicents) ||
    unitPriceMillicents < 0 ||
    unitPriceMillicents >= chainUnitMillicents
  ) {
    return "price_not_lower";
  }
  const { reasonCode, reasonNote } = gesture;
  return reasonCode.trim() === "" || (reasonCode === OTHER_REASON && reasonNote.trim() === "")
    ? "reason_missing"
    : null;
}
