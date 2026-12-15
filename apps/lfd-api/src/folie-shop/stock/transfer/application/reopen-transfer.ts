import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { TransferReservations } from "../domain/ports/transfer-reservations.js";
import { TransferRepository } from "../domain/ports/transfer.repository.js";
import { TRANSFER_FACTS } from "../domain/transfer-facts.js";
import { mutateTransfer } from "./transfer-support.js";

export class ReopenTransferCommand {
  constructor(readonly transferId: string) {}
}

/**
 * Remet un transfert préparé en brouillon, et relâche ses réservations : c'est la
 * sortie quand une pièce ne se trouve pas, puisqu'une expédition sort exactement
 * ce qui est réservé (`plan-stock.md`, § 5.4).
 */
@CommandHandler(ReopenTransferCommand)
export class ReopenTransferHandler implements ICommandHandler<ReopenTransferCommand, void> {
  constructor(
    private readonly transfers: TransferRepository,
    private readonly reservations: TransferReservations,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
  ) {}

  execute(command: ReopenTransferCommand): Promise<void> {
    return mutateTransfer(
      { transfers: this.transfers, journal: this.journal, uow: this.uow },
      command.transferId,
      TRANSFER_FACTS.reopened,
      async (transfer) => {
        transfer.reopen();
        await this.reservations.release(transfer.id);
        return {};
      },
    );
  }
}
