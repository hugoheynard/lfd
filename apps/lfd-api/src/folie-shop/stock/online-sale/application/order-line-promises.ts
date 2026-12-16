import { Injectable } from "@nestjs/common";

import { compareCodes } from "../../ledger/domain/services/stock-posting.js";
import { PreorderBook } from "../../preorder/domain/ports/preorder-book.js";
import { StockReservationRepository } from "../../reservation/domain/ports/stock-reservation.repository.js";
import { StockGestureLock } from "../../shared/domain/ports/stock-gesture-lock.js";
import {
  DuplicateOrderLineError,
  OrderLineAlreadyPromisedError,
} from "../domain/errors/online-sale-errors.js";
import { orderLineGesture, orderLineHolder } from "../domain/order-line.js";
import { OrderLineSaleRepository } from "../domain/ports/order-line-sale.repository.js";

/**
 * **Une ligne de commande n'a qu'une promesse** : la vendre fait partir tout ce
 * qu'elle tient, donc une seconde réservation ferait partir ses pièces deux
 * fois. Un verrou par ligne range deux demandes l'une derrière l'autre ; il se
 * prend avant tout verrou de stock.
 */
@Injectable()
export class OrderLinePromises {
  constructor(
    private readonly lock: StockGestureLock,
    private readonly reservations: StockReservationRepository,
    private readonly preorders: PreorderBook,
    private readonly sales: OrderLineSaleRepository,
  ) {}

  /** @throws {DuplicateOrderLineError | OrderLineAlreadyPromisedError} */
  async claim(orderLineRefs: readonly string[]): Promise<void> {
    const sorted = [...orderLineRefs].sort(compareCodes);
    const twice = sorted.find((ref, index) => ref === sorted[index - 1]);
    if (twice !== undefined) {
      throw new DuplicateOrderLineError(twice);
    }
    for (const ref of sorted) {
      await this.lock.hold(orderLineGesture(ref));
    }
    for (const ref of sorted) {
      if ((await this.reservations.liveOf(orderLineHolder(ref))).length > 0) {
        throw new OrderLineAlreadyPromisedError(ref, "reserved");
      }
      if ((await this.preorders.waitingFor(ref)) !== null) {
        throw new OrderLineAlreadyPromisedError(ref, "preordered");
      }
      if ((await this.sales.load(ref)) !== null) {
        throw new OrderLineAlreadyPromisedError(ref, "sold");
      }
    }
  }
}
