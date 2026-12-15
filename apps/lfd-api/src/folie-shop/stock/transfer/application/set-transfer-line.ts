import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { TransferRepository } from "../domain/ports/transfer.repository.js";
import { TRANSFER_FACTS } from "../domain/transfer-facts.js";
import { mutateTransfer } from "./transfer-support.js";

export class SetTransferLineCommand {
  constructor(
    readonly transferId: string,
    readonly sku: string,
    readonly quantity: number,
  ) {}
}

/**
 * Pose la quantité d'un SKU dans un brouillon, ou l'y ajoute (`plan-stock.md`, § 5.7).
 */
@CommandHandler(SetTransferLineCommand)
export class SetTransferLineHandler implements ICommandHandler<SetTransferLineCommand, void> {
  constructor(
    private readonly transfers: TransferRepository,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
  ) {}

  execute(command: SetTransferLineCommand): Promise<void> {
    return mutateTransfer(
      { transfers: this.transfers, journal: this.journal, uow: this.uow },
      command.transferId,
      TRANSFER_FACTS.lineSet,
      (transfer) =>
        transfer.setLine(command.sku, command.quantity)
          ? { sku: command.sku, quantity: command.quantity }
          : null,
    );
  }
}
