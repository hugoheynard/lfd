import { Injectable } from "@nestjs/common";
import { CommandBus } from "@nestjs/cqrs";

import type { OrderLineToReserve } from "../../channels/online-sale.desk.js";
import type { StockPostingLine } from "../../ledger/domain/stock-posting-line.js";
import { ConsumeStockReservationsCommand } from "../../reservation/application/consume-stock-reservations.js";
import { PlaceStockReservationsCommand } from "../../reservation/application/place-stock-reservations.js";
import { ORDER_LINE_SOURCE_TYPE, orderLineHolder } from "../domain/order-line.js";
import { OrderLineReservations } from "../domain/ports/order-line-reservations.js";

/** Par les gestes du sous-contexte : leur unité de travail rejoint celle de la vente. */
@Injectable()
export class BusOrderLineReservations extends OrderLineReservations {
  constructor(private readonly commands: CommandBus) {
    super();
  }

  async place(lines: readonly OrderLineToReserve[], expiresAt: Date | null): Promise<void> {
    const [first] = lines;
    if (first === undefined) {
      return;
    }
    await this.commands.execute<PlaceStockReservationsCommand, void>(
      new PlaceStockReservationsCommand(
        orderLineHolder(first.orderLineRef),
        lines.map(({ orderLineRef, sourceId, sku, quantity }) => ({
          ...{ locationId: sourceId, itemRef: sku, quantity },
          holder: orderLineHolder(orderLineRef),
        })),
        expiresAt,
        "web",
      ),
    );
  }

  async consume(orderLineRef: string, lines: readonly StockPostingLine[]): Promise<void> {
    await this.commands.execute<ConsumeStockReservationsCommand, void>(
      new ConsumeStockReservationsCommand(
        orderLineHolder(orderLineRef),
        { type: ORDER_LINE_SOURCE_TYPE, id: orderLineRef },
        lines,
      ),
    );
  }
}
