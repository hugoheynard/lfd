import { Injectable } from "@nestjs/common";
import { CommandBus } from "@nestjs/cqrs";

import type { StockPostingLine } from "../../ledger/domain/stock-posting-line.js";
import { ConsumeStockReservationsCommand } from "../../reservation/application/consume-stock-reservations.js";
import { PlaceStockReservationsCommand } from "../../reservation/application/place-stock-reservations.js";
import { ReleaseStockReservationsCommand } from "../../reservation/application/release-stock-reservations.js";
import type { StockReservationHolder } from "../../reservation/domain/entities/stock-reservation.js";
import {
  TRANSFER_HOLDER_TYPE,
  TransferReservations,
} from "../domain/ports/transfer-reservations.js";
import { TRANSFER_SOURCE_TYPE } from "../domain/services/transfer-posting.js";

/**
 * Les réservations d'un transfert, par les gestes du sous-contexte : leur
 * unité de travail rejoint celle du transfert, tout part ensemble ou rien ne
 * part. Une réservation de transfert ne s'échoit pas.
 */
@Injectable()
export class BusTransferReservations extends TransferReservations {
  constructor(private readonly commands: CommandBus) {
    super();
  }

  async hold(
    transferId: string,
    originId: string,
    lines: readonly { readonly sku: string; readonly quantity: number }[],
  ): Promise<void> {
    await this.commands.execute<PlaceStockReservationsCommand, void>(
      new PlaceStockReservationsCommand(
        holderOf(transferId),
        lines.map(({ sku, quantity }) => ({ locationId: originId, itemRef: sku, quantity })),
        null,
        "internal",
      ),
    );
  }

  async release(transferId: string): Promise<void> {
    await this.commands.execute<ReleaseStockReservationsCommand, void>(
      new ReleaseStockReservationsCommand(holderOf(transferId)),
    );
  }

  async consume(transferId: string, lines: readonly StockPostingLine[]): Promise<void> {
    await this.commands.execute<ConsumeStockReservationsCommand, void>(
      new ConsumeStockReservationsCommand(
        holderOf(transferId),
        { type: TRANSFER_SOURCE_TYPE, id: transferId },
        lines,
      ),
    );
  }
}

/** Le détenteur opaque des réservations : une valeur écrite. */
function holderOf(transferId: string): StockReservationHolder {
  return { type: TRANSFER_HOLDER_TYPE, id: transferId };
}
