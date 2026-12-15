import type { DepartingGesture } from "../../../orders/domain/value-objects/departing-gesture.js";
import { sameGestures } from "./delivered-review-gestures.js";

/** Un geste du bon tel que l'auteur l'a vu : l'ordre de la liste dit son rang. */
export type SeenGesture = Omit<DepartingGesture, "rank">;

/** Les gestes du bon, avant et après la revue. */
export interface NoteGesturesSeen {
  readonly before: readonly SeenGesture[];
  readonly after: readonly SeenGesture[];
}

/** Un complément ramené sur le bon, et ce qu'il facturait, en centimes. */
export interface MovedGestureOrderSeen {
  readonly orderId: string;
  readonly orderNumber: string;
  readonly totalHtCents: number;
  readonly totalCents: number;
}

/** La part des gestes dans ce que l'auteur a vu ; un champ absent : rien à en dire. */
export interface ReviewGesturesSeen {
  readonly noteGestures?: NoteGesturesSeen | undefined;
  readonly movedGestureOrders?: readonly MovedGestureOrderSeen[] | undefined;
}

/**
 * `seen` ne nomme les gestes que s'il y en a : une revue sans geste garde le
 * `seen`, et l'empreinte d'intention, qu'elle avait avant eux.
 */
export function gesturesSeenOf(
  before: readonly DepartingGesture[],
  after: readonly DepartingGesture[],
  moved: readonly MovedGestureOrderSeen[],
): ReviewGesturesSeen {
  return {
    ...(before.length + after.length === 0
      ? {}
      : { noteGestures: { before: before.map(seenOf), after: after.map(seenOf) } }),
    ...(moved.length === 0 ? {} : { movedGestureOrders: moved }),
  };
}

function seenOf({ rank: _rank, ...gesture }: DepartingGesture): SeenGesture {
  return gesture;
}

/**
 * **La revue change-t-elle l'état des gestes ?** — poser, modifier, retirer,
 * ramener un complément. C'est ce que le droit « Geste commercial » garde, jugé
 * sur l'écart avec l'état vivant et non sur la présence d'un geste : retirer
 * tous les gestes n'en porte plus aucun, et le demande.
 */
export function changesGestures(seen: ReviewGesturesSeen): boolean {
  const { noteGestures, movedGestureOrders = [] } = seen;
  return (
    movedGestureOrders.length > 0 ||
    (noteGestures !== undefined && !sameGestures(noteGestures.before, noteGestures.after))
  );
}

/** Les mêmes gestes, aux mêmes prix, dans le même ordre, et les mêmes compléments ? */
export function sameGesturesSeen(actual: ReviewGesturesSeen, seen: ReviewGesturesSeen): boolean {
  return (
    samePriced(actual.noteGestures?.before, seen.noteGestures?.before) &&
    samePriced(actual.noteGestures?.after, seen.noteGestures?.after) &&
    sameMoved(actual.movedGestureOrders ?? [], seen.movedGestureOrders ?? [])
  );
}

function samePriced(
  left: readonly SeenGesture[] = [],
  right: readonly SeenGesture[] = [],
): boolean {
  return (
    left.length === right.length &&
    left.every((one, index) => {
      const other = right[index];
      return (
        other !== undefined &&
        sameGestures([one], [other]) &&
        one.chainUnitMillicents === other.chainUnitMillicents &&
        one.unitPriceMillicents === other.unitPriceMillicents
      );
    })
  );
}

function sameMoved(
  left: readonly MovedGestureOrderSeen[],
  right: readonly MovedGestureOrderSeen[],
): boolean {
  const byId = new Map(right.map((one) => [one.orderId, one]));
  return (
    left.length === right.length &&
    left.every((one) => {
      const other = byId.get(one.orderId);
      return (
        other !== undefined &&
        one.totalHtCents === other.totalHtCents &&
        one.totalCents === other.totalCents
      );
    })
  );
}
