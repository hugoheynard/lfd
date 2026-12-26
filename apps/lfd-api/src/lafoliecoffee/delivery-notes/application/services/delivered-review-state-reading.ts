import { Injectable } from "@nestjs/common";

import { OrderNotFoundError } from "../../../orders/domain/errors/order-errors.js";
import { OrderProgressForDeliveryNote } from "../../../orders/domain/ports/order-progress-for-delivery-note.js";
import type { DeliveryNoteState } from "../../domain/entities/delivery-note.js";
import { DeliveredCorrectionRefusedError } from "../../domain/errors/delivered-correction-errors.js";
import { MovedGestureOrderRefusedError } from "../../domain/errors/note-gesture-errors.js";
import {
  DeliveredReviewStateReader,
  type DeliveredReviewState,
  type ReviewMovableOrder,
} from "../../domain/ports/delivered-review-state.reader.js";
import { DeliveryNoteRepository } from "../../domain/ports/delivery-note.repository.js";
import { mixedSharesOf } from "../../domain/services/offered-share.js";
import { recopiedGesturesOf } from "../../domain/services/moved-gestures.js";
import { reviewNoteArticlesOf } from "../../domain/services/review-note-articles.js";
import { DeliveredCorrectionJudge } from "./delivered-correction-judge.js";
import { MovedGestureOrders, type MovableGestureOrderVerdict } from "./moved-gesture-orders.js";

/** L'implémentation de {@link DeliveredReviewStateReader} : le bon remis, sa correction vivante, ses compléments. */
@Injectable()
export class DeliveredReviewStateReading extends DeliveredReviewStateReader {
  constructor(
    private readonly orders: OrderProgressForDeliveryNote,
    private readonly notes: DeliveryNoteRepository,
    private readonly corrections: DeliveredCorrectionJudge,
    private readonly moves: MovedGestureOrders,
  ) {
    super();
  }

  async stateOf(orderId: string): Promise<DeliveredReviewState> {
    const order = await this.orders.progressOf(orderId);
    if (order === null) {
      throw new OrderNotFoundError(orderId);
    }
    const note = (await this.notes.loadForOrders([orderId])).find(
      (one) => one.isLive && one.status === "handed_over",
    );
    if (note === undefined) {
      throw new DeliveredCorrectionRefusedError(order.orderNumber, { kind: "no_handed_over_note" });
    }
    const gestures = await this.corrections.liveGesturesOf(orderId);
    const verdicts = await this.moves.verdictsOn(orderId);
    return {
      orderId,
      orderNumber: order.orderNumber,
      noteNumber: note.number,
      lines: linesOf(order.lines, note.toState()),
      noteGestures: gestures.map(({ rank: _rank, ...gesture }) => gesture),
      movableGestureOrders: verdicts.map((verdict) => movableOf(order.orderNumber, verdict)),
    };
  }
}

/** Le commandé de chaque article du bon, toutes ses lignes sommées. */
function linesOf(
  ordered: readonly { readonly sku: string; readonly quantity: number; readonly gift?: boolean }[],
  note: DeliveryNoteState,
): DeliveredReviewState["lines"] {
  const orderedShares = mixedSharesOf(ordered);
  return reviewNoteArticlesOf(note.lines).map((article) => ({
    sku: article.sku,
    productName: article.productName,
    saleUnit: article.saleUnit,
    orderedQuantity: ordered
      .filter((line) => line.sku === article.sku)
      .reduce((sum, line) => sum + line.quantity, 0),
    deliveredQuantity: article.quantity,
    unitPriceMillicents: article.unitPriceMillicents,
    ...(article.offeredQuantity === undefined
      ? {}
      : {
          offeredQuantity: article.offeredQuantity,
          orderedOfferedQuantity: orderedShares.get(article.sku)?.offered ?? 0,
        }),
  }));
}

function movableOf(
  reference: string,
  { order, refusal }: MovableGestureOrderVerdict,
): ReviewMovableOrder {
  const { orderId, orderNumber, totalHtCents, totalCents, lines } = order;
  const said = recopiedGesturesOf(order);
  return {
    orderId,
    orderNumber,
    totalHtCents,
    totalCents,
    gestures: lines
      .filter((line) => line.gesture !== null)
      .flatMap((line, index) => {
        const gesture = said[index];
        return gesture === undefined
          ? []
          : [
              {
                ...gesture,
                chainUnitMillicents: line.gesture?.chainUnitMillicents ?? line.unitPriceMillicents,
                unitPriceMillicents: line.unitPriceMillicents,
              },
            ];
      }),
    refusal:
      refusal === null
        ? null
        : new MovedGestureOrderRefusedError(reference, orderNumber, refusal).message,
  };
}
