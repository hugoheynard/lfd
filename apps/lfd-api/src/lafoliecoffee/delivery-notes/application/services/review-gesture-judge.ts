import { Injectable } from "@nestjs/common";

import type { DepartingQuantity } from "../../../orders/domain/entities/shortfall-decision.js";
import { OrderLinePriceLimitsReader } from "../../../orders/domain/ports/order-line-price-limits.reader.js";
import type { DeliveryNoteOrderProgress } from "../../../orders/domain/ports/order-progress-for-delivery-note.js";
import { isOfferRegime } from "../../../orders/domain/services/settlement-regime.js";
import type { DepartingGesture } from "../../../orders/domain/value-objects/departing-gesture.js";
import type { MovableGestureOrder } from "../../../orders/supplement/domain/ports/movable-gesture-orders.reader.js";
import { GestureOnOfferedOrderError } from "../../domain/errors/delivered-review-errors.js";
import {
  ensureGesturesFit,
  mergedGesturesOf,
  noteGesturesOf,
  sameGestures,
  type SaidGesture,
} from "../../domain/services/delivered-review-gestures.js";
import type { DeliveredReviewSaid } from "../../domain/services/delivered-review-lines.js";
import { broughtBackOf, recopiedGesturesOf } from "../../domain/services/moved-gestures.js";
import { DeliveredCorrectionJudge } from "./delivered-correction-judge.js";
import { MovedGestureOrders } from "./moved-gesture-orders.js";

/** Les gestes d'une revue, avant de connaître ce qui reste livré. */
export interface ReviewGestures {
  /** Les gestes du bon aujourd'hui. */
  readonly live: readonly DepartingGesture[];
  /** L'état voulu ; `null` : la revue n'y touche pas. */
  readonly wanted: readonly SaidGesture[] | null;
  /** Les compléments ramenés, jugés. */
  readonly moved: readonly MovableGestureOrder[];
  /** Leurs articles, rendus au livré. */
  readonly broughtBack: readonly DepartingQuantity[];
}

/**
 * **Le juge des gestes commerciaux d'une revue** (`plan-geste-sur-le-bon.md`,
 * §§ 2.2, 2.4 et 4.2), en deux temps que le juge de la revue sépare : l'état
 * voulu contre l'état vivant, puis — le livré final connu — leurs prix.
 *
 * « Touché » se juge contre l'état VIVANT : renvoyer les gestes en place ne
 * touche pas le bon. Non touchés, ils sont rendus tels que la correction les
 * garde, prix figés compris : recomposer ne retarife jamais.
 */
@Injectable()
export class ReviewGestureJudge {
  constructor(
    private readonly corrections: DeliveredCorrectionJudge,
    private readonly limits: OrderLinePriceLimitsReader,
    private readonly orders: MovedGestureOrders,
  ) {}

  /** La revue change-t-elle quelque chose des gestes du bon ? Aucun complément n'est encore jugé. */
  async touches(orderId: string, said: DeliveredReviewSaid): Promise<boolean> {
    if ((said.movedGestureOrders ?? []).length > 0) {
      return true;
    }
    return (
      said.noteGestures !== undefined &&
      !sameGestures(await this.corrections.liveGesturesOf(orderId), said.noteGestures)
    );
  }

  /**
   * L'état voulu. Sans état dit, les gestes des compléments ramenés s'ajoutent
   * à ceux du bon ; dit, il est entier, les leurs compris.
   *
   * @throws {MovedGestureOrderRefusedError} un complément ne se ramène pas.
   */
  async wantedOf(
    order: DeliveryNoteOrderProgress,
    said: DeliveredReviewSaid,
  ): Promise<ReviewGestures> {
    const live = await this.corrections.liveGesturesOf(order.orderId);
    const moved = await this.orders.examine(order, said.movedGestureOrders ?? []);
    const asked = said.noteGestures ?? mergedGesturesOf(live, moved.flatMap(recopiedGesturesOf));
    return {
      live,
      wanted: moved.length === 0 && sameGestures(live, asked) ? null : asked,
      moved,
      broughtBack: broughtBackOf(moved),
    };
  }

  /**
   * Les gestes du bon après la revue, mesurés sur ce qui reste parti et
   * chiffrés au prix figé de la commande.
   *
   * @throws {GestureOnOfferedOrderError} rien n'est facturé, il n'y a rien à réduire.
   * @throws les refus de `noteGesturesOf` et de `ensureGesturesFit`.
   */
  async pricedOf(
    order: DeliveryNoteOrderProgress,
    departing: readonly DepartingQuantity[],
    { live, wanted }: ReviewGestures,
  ): Promise<readonly DepartingGesture[]> {
    if (wanted === null) {
      return live;
    }
    if (wanted.length === 0) {
      return [];
    }
    const regime = await this.corrections.regimeOf(order);
    if (isOfferRegime(regime)) {
      throw new GestureOnOfferedOrderError(
        order.orderNumber,
        regime === "in_house" ? "une commande interne" : "offerte",
      );
    }
    const gestures = noteGesturesOf(order, wanted, await this.limits.limitsOf(order.orderId));
    ensureGesturesFit(order, departing, gestures);
    return gestures;
  }
}
