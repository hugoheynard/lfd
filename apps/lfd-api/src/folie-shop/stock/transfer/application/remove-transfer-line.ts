import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { TransferRepository } from "../domain/ports/transfer.repository.js";
import { TRANSFER_FACTS } from "../domain/transfer-facts.js";
import { mutateTransfer } from "./transfer-support.js";

export class RemoveTransferLineCommand {
  constructor(
    readonly transferId: string,
    readonly sku: string,
  ) {}
}

/**
 * Retire un SKU d'un brouillon, avec ce qui en était déjà noté pris.
 */
@CommandHandler(RemoveTransferLineCommand)
export class RemoveTransferLineHandler implements ICommandHandler<RemoveTransferLineCommand, void> {
  constructor(
    private readonly transfers: TransferRepository,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
  ) {}

  execute(command: RemoveTransferLineCommand): Promise<void> {
    return mutateTransfer(
      { transfers: this.transfers, journal: this.journal, uow: this.uow },
      command.transferId,
      TRANSFER_FACTS.lineRemoved,
      (transfer) => {
        transfer.removeLine(command.sku);
        return { sku: command.sku };
      },
    );
  }
}
