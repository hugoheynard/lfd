import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { Clock } from "../../../../platform/time/clock.js";
import { TransitNotOpenError } from "../domain/errors/transfer-errors.js";
import { TransferReservations } from "../domain/ports/transfer-reservations.js";
import { TransitPlace } from "../domain/ports/transit-place.js";
import { TransferRepository } from "../domain/ports/transfer.repository.js";
import { departureLines } from "../domain/services/transfer-posting.js";
import { TRANSFER_FACTS } from "../domain/transfer-facts.js";
import { mutateTransfer } from "./transfer-support.js";

export class ShipTransferCommand {
  constructor(readonly transferId: string) {}
}

/**
 * **Expédie** un transfert : ses réservations sont consommées et les pièces
 * prélevées passent au transit, avec leur valeur, dans une seule transaction
 * (`plan-stock.md`, § 5.7). Définitif.
 *
 * @throws {TransitNotOpenError} aucun transit n'est ouvert.
 * @throws {StockShortageError} une adresse ne tient plus les pièces notées prises.
 */
@CommandHandler(ShipTransferCommand)
export class ShipTransferHandler implements ICommandHandler<ShipTransferCommand, void> {
  constructor(
    private readonly transfers: TransferRepository,
    private readonly reservations: TransferReservations,
    private readonly transit: TransitPlace,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  execute(command: ShipTransferCommand): Promise<void> {
    return mutateTransfer(
      { transfers: this.transfers, journal: this.journal, uow: this.uow },
      command.transferId,
      TRANSFER_FACTS.shipped,
      async (transfer) => {
        transfer.ship(this.clock.now());
        const transit = await this.transit.find();
        if (transit === null) {
          throw new TransitNotOpenError(transfer.reference);
        }
        await this.reservations.consume(
          transfer.id,
          departureLines(transfer.originId, transfer.picks, transit),
        );
        return { pieces: transfer.pieces };
      },
    );
  }
}
