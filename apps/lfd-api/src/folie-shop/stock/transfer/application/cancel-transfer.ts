import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { Clock } from "../../../../platform/time/clock.js";
import { TransferReservations } from "../domain/ports/transfer-reservations.js";
import { TransferRepository } from "../domain/ports/transfer.repository.js";
import { TRANSFER_FACTS } from "../domain/transfer-facts.js";
import { mutateTransfer } from "./transfer-support.js";

export class CancelTransferCommand {
  constructor(readonly transferId: string) {}
}

/**
 * Annule un transfert qui n'est pas parti ; préparé, ses pièces redeviennent
 * disponibles (`plan-stock.md`, § 5.7).
 */
@CommandHandler(CancelTransferCommand)
export class CancelTransferHandler implements ICommandHandler<CancelTransferCommand, void> {
  constructor(
    private readonly transfers: TransferRepository,
    private readonly reservations: TransferReservations,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  execute(command: CancelTransferCommand): Promise<void> {
    return mutateTransfer(
      { transfers: this.transfers, journal: this.journal, uow: this.uow },
      command.transferId,
      TRANSFER_FACTS.cancelled,
      async (transfer) => {
        if (transfer.cancel(this.clock.now())) {
          await this.reservations.release(transfer.id);
        }
        return {};
      },
    );
  }
}
