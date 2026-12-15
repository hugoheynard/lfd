import { lineTotalCents, saleQuantity } from "@lfd/money";

import type { DepartingGesture } from "../../../orders/domain/value-objects/departing-gesture.js";
import type { MovableGestureLine } from "../../../orders/supplement/domain/ports/movable-gesture-orders.reader.js";
import { sameGestures } from "./delivered-review-gestures.js";
import type {
  ReviewNoteGestureFigures,
  ReviewNoteLineFigures,
} from "./delivered-review-figures.types.js";
import type { ReviewNoteArticle } from "./review-note-articles.js";

/** Les gestes du bon avant et après la revue, et les lignes des compléments qu'elle ramène. */
export interface FiguredGestures {
  readonly before: readonly DepartingGesture[];
  readonly after: readonly DepartingGesture[];
  readonly movedLines: readonly Pick<MovableGestureLine, "sku" | "quantity" | "lineTotalCents">[];
}

/** Ce que les gestes ajoutent à la ligne de chiffres d'un article. */
type GestureFigures = Pick<
  ReviewNoteLineFigures,
  "noteGestures" | "orderPriceQuantity" | "orderPriceCents" | "gestureCents" | "movedGestureCents"
>;

/** Les gestes d'UN article, tels que sa ligne de chiffres les lit. */
export interface LineGestures {
  /** Les gestes de l'article changent avec la revue. */
  readonly changed: boolean;
  /** Ses articles sous un geste qui ne bouge pas : leur prix figé n'entre dans aucun écart. */
  readonly steadyQuantity: number;
  /** Ses articles rendus par les compléments ramenés. */
  readonly broughtBack: number;
  /**
   * Les chiffres, une fois connu ce qui reste livré et ce que l'écart de
   * quantité a déjà compté : le geste porte exactement le reste, l'écart d'un
   * centime de la découpe compris.
   */
  readonly figuresOn: (delivered: number, countedCents: number) => GestureFigures;
}

const NONE: FiguredGestures = { before: [], after: [], movedLines: [] };

export function lineGesturesOf(
  gestures: FiguredGestures = NONE,
  line: ReviewNoteArticle,
): LineGestures {
  const on = <G extends { readonly sku: string }>(all: readonly G[]) =>
    all.filter((one) => one.sku === line.sku);
  const after = on(gestures.after);
  const moved = on(gestures.movedLines);
  const changed = !sameGestures(on(gestures.before), after);
  const inUnit = (quantity: number) => saleQuantity(quantity, line.saleUnit);
  return {
    changed,
    steadyQuantity: changed ? 0 : line.gesturedQuantity,
    broughtBack: moved.reduce((sum, one) => sum + one.quantity, 0),
    figuresOn: (delivered, countedCents) => {
      const noteGestures = after.map(({ rank: _rank, ...gesture }): ReviewNoteGestureFigures => ({
        ...gesture,
        amountCents: lineTotalCents(gesture.unitPriceMillicents, inUnit(gesture.quantity)),
      }));
      const orderPriceQuantity =
        delivered - after.reduce((sum, gesture) => sum + gesture.quantity, 0);
      const untouched = !changed && delivered === line.quantity;
      const orderPriceCents = untouched
        ? line.atOrderPriceCents
        : lineTotalCents(line.unitPriceMillicents, inUnit(orderPriceQuantity));
      const billed = orderPriceCents + noteGestures.reduce((sum, one) => sum + one.amountCents, 0);
      return {
        noteGestures,
        orderPriceQuantity,
        orderPriceCents,
        gestureCents: changed
          ? billed - (line.atOrderPriceCents + line.gesturedCents) - countedCents
          : 0,
        movedGestureCents: 0 - moved.reduce((sum, one) => sum + one.lineTotalCents, 0),
      };
    },
  };
}
