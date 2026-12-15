import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { TransferRepository } from "../domain/ports/transfer.repository.js";
import { TRANSFER_FACTS } from "../domain/transfer-facts.js";
import { mutateTransfer } from "./transfer-support.js";

export class CorrectTransferCountCommand {
  constructor(
    readonly transferId: string,
    readonly sku: string,
    readonly counted: number,
  ) {}
}

/**
 * Pose à la main le compté d'un SKU à l'arrivée : il remplace ce que les lectures
 * avaient donné (`plan-stock.md`, § 5.7, § 6).
 */
@CommandHandler(CorrectTransferCountCommand)
export class CorrectTransferCountHandler implements ICommandHandler<
  CorrectTransferCountCommand,
  void
> {
  constructor(
    private readonly transfers: TransferRepository,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
  ) {}

  execute(command: CorrectTransferCountCommand): Promise<void> {
    return mutateTransfer(
      { transfers: this.transfers, journal: this.journal, uow: this.uow },
      command.transferId,
      TRANSFER_FACTS.countCorrected,
      (transfer) =>
        transfer.setCount(command.sku, command.counted)
          ? { sku: command.sku, countedPieces: command.counted }
          : null,
    );
  }
}
