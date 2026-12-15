import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { Clock } from "../../../../platform/time/clock.js";
import { StockLocationRepository } from "../../location/domain/ports/stock-location.repository.js";
import { StockPostings } from "../../reservation/domain/ports/stock-postings.js";
import { TransitNotOpenError } from "../domain/errors/transfer-errors.js";
import { TransitPlace } from "../domain/ports/transit-place.js";
import { TransferRepository } from "../domain/ports/transfer.repository.js";
import { arrivalLines, TRANSFER_SOURCE_TYPE } from "../domain/services/transfer-posting.js";
import { TRANSFER_FACTS } from "../domain/transfer-facts.js";
import { mutateTransfer, receivingPlace } from "./transfer-support.js";

export class ReceiveTransferCommand {
  constructor(
    readonly transferId: string,
    /** `null` : l'adresse de naissance de la destination. */
    readonly binId: string | null,
    /** L'équipe confirme qu'aucune pièce n'est arrivée. */
    readonly everythingLost: boolean,
  ) {}
}

/**
 * **Réceptionne** un transfert : le compté entre à la destination, ce qui manque
 * sort du transit comme perte, son motif gardé sur la ligne (`plan-stock.md`,
 * § 5.7). Définitif : une erreur de comptage se corrige par un inventaire.
 */
@CommandHandler(ReceiveTransferCommand)
export class ReceiveTransferHandler implements ICommandHandler<ReceiveTransferCommand, void> {
  constructor(
    private readonly transfers: TransferRepository,
    private readonly locations: StockLocationRepository,
    private readonly transit: TransitPlace,
    private readonly postings: StockPostings,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  execute(command: ReceiveTransferCommand): Promise<void> {
    return mutateTransfer(
      { transfers: this.transfers, journal: this.journal, uow: this.uow },
      command.transferId,
      TRANSFER_FACTS.received,
      async (transfer) => {
        const transit = await this.transit.find();
        if (transit === null) {
          throw new TransitNotOpenError(transfer.reference);
        }
        const place = await receivingPlace(this.locations, transfer.destinationId, command.binId);
        transfer.receive({
          binId: place.binId,
          everythingLost: command.everythingLost,
          at: this.clock.now(),
        });
        await this.postings.post(
          { type: TRANSFER_SOURCE_TYPE, id: transfer.id },
          arrivalLines(transfer.lines, transit, place),
        );
        return {
          receivedPieces: transfer.lines.reduce((sum, line) => sum + (line.received ?? 0), 0),
          lostPieces: transfer.lines.reduce((sum, line) => sum + (line.lost ?? 0), 0),
        };
      },
    );
  }
}
