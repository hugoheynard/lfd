import { lineTotalCents, saleQuantity, type SaleUnit } from "@lfd/money";

import type { SupplementLine } from "../../../orders/supplement/domain/services/supplement-outcome.js";
import { DeliveredReviewUnpricedLineError } from "../errors/delivered-review-errors.js";
import { gesturesOf, type ReviewGesture } from "./delivered-review-gestures.js";

/** Ce que le geste fait à une ligne du bon, tel que les chiffres le portent. */
export interface LineGestureFigures {
  readonly gestureQuantity: number;
  readonly chainUnitMillicents: number | null;
  readonly gestureUnitMillicents: number | null;
  readonly gestureCents: number;
}

/** Une ligne sans geste. */
export const NO_GESTURE_FIGURES: LineGestureFigures = {
  gestureQuantity: 0,
  chainUnitMillicents: null,
  gestureUnitMillicents: null,
  gestureCents: 0,
};

/** La ligne du bon, telle que le geste la lit : son prix, son unité, et ce qui reste parti. */
export interface GesturedNoteLine {
  readonly sku: string;
  readonly saleUnit: SaleUnit;
  readonly unitPriceMillicents: number;
  /** Ce qui reste parti après la correction et les remplacés repris, avant le geste. */
  readonly remaining: number;
}

/**
 * **Ce que le geste fait à une ligne du bon, HT** (`plan-geste-commercial.md`,
 * § 2.4) — pur. Les N articles quittent le bon au prix de la ligne, par
 * l'arrondi même du bon (`total(D) − total(D − N)`), et reviennent au prix du
 * geste, au total de la ligne du complément « geste ». L'écart d'un centime
 * entre `total(Q)` et `total(Q − N) + total(N)` y est montré, jamais compensé.
 *
 * @throws {DeliveredReviewUnpricedLineError} le complément « geste » ne porte pas la ligne.
 */
export function lineGestureFiguresOf(
  reference: string,
  line: GesturedNoteLine,
  gesture: ReviewGesture | undefined,
  gestureLines: readonly SupplementLine[],
): LineGestureFigures {
  if (gesture === undefined) {
    return NO_GESTURE_FIGURES;
  }
  const priced = gestureLines.find((one) => one.sku === line.sku);
  if (priced === undefined) {
    throw new DeliveredReviewUnpricedLineError(reference, line.sku);
  }
  const totalOf = (quantity: number) =>
    lineTotalCents(line.unitPriceMillicents, saleQuantity(quantity, line.saleUnit));
  const leaves = totalOf(line.remaining) - totalOf(line.remaining - gesture.quantity);
  return {
    gestureQuantity: gesture.quantity,
    chainUnitMillicents: priced.chainUnitMillicents ?? null,
    gestureUnitMillicents: priced.unitPriceMillicents,
    gestureCents: priced.lineTotalCents - leaves,
  };
}

/** Ce que le geste lit de la revue : sa référence, ses gestes, les lignes de son complément. */
export interface GestureFiguresInput {
  readonly reference: string;
  readonly request: { readonly gestures?: readonly ReviewGesture[] | undefined };
  readonly gestureLines?: readonly SupplementLine[] | undefined;
}

/** Le geste d'une ligne du bon, s'il y en a un ; `remaining` : ce qui reste parti avant lui. */
export function gestureOfLine(
  input: GestureFiguresInput,
  line: Omit<GesturedNoteLine, "remaining">,
  remaining: number,
): LineGestureFigures {
  const said = gesturesOf(input.request).find((one) => one.sku === line.sku);
  return lineGestureFiguresOf(
    input.reference,
    { ...line, remaining },
    said,
    input.gestureLines ?? [],
  );
}
