import { Injectable } from "@nestjs/common";
import { CommandBus } from "@nestjs/cqrs";

import {
  OnlineSaleDesk,
  type OrderLineToReserve,
  type PickedPieces,
} from "../../channels/online-sale.desk.js";
import { ReleaseOrderLinesCommand } from "./release-order-lines.js";
import { ReserveOrderLinesCommand } from "./reserve-order-lines.js";
import { SellOrderLineCommand } from "./sell-order-line.js";

/** Le comptoir publié, rendu par les gestes du sous-contexte : leur unité de travail rejoint celle de l'appelant. */
@Injectable()
export class BusOnlineSaleDesk extends OnlineSaleDesk {
  constructor(private readonly commands: CommandBus) {
    super();
  }

  reserve(lines: readonly OrderLineToReserve[], expiresAt: Date | null): Promise<void> {
    return this.commands.execute<ReserveOrderLinesCommand, void>(
      new ReserveOrderLinesCommand(lines, expiresAt),
    );
  }

  release(orderLineRefs: readonly string[]): Promise<void> {
    return this.commands.execute<ReleaseOrderLinesCommand, void>(
      new ReleaseOrderLinesCommand(orderLineRefs),
    );
  }

  sell(orderLineRef: string, picked?: readonly PickedPieces[]): Promise<void> {
    return this.commands.execute<SellOrderLineCommand, void>(
      new SellOrderLineCommand(orderLineRef, picked ?? null),
    );
  }
}
