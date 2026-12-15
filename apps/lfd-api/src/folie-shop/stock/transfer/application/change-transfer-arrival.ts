import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { TransferRepository } from "../domain/ports/transfer.repository.js";
import { TRANSFER_FACTS } from "../domain/transfer-facts.js";
import { mutateTransfer } from "./transfer-support.js";

export class ChangeTransferArrivalCommand {
  constructor(
    readonly transferId: string,
    readonly expectedArrivalOn: string,
  ) {}
}

/**
 * Change le jour d'arrivée prévu, jusqu'à la réception : c'est lui que l'à venir de
 * la destination annonce (`plan-stock.md`, § 5.5).
 */
@CommandHandler(ChangeTransferArrivalCommand)
export class ChangeTransferArrivalHandler implements ICommandHandler<
  ChangeTransferArrivalCommand,
  void
> {
  constructor(
    private readonly transfers: TransferRepository,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
  ) {}

  execute(command: ChangeTransferArrivalCommand): Promise<void> {
    return mutateTransfer(
      { transfers: this.transfers, journal: this.journal, uow: this.uow },
      command.transferId,
      TRANSFER_FACTS.etaChanged,
      (transfer) => {
        const from = transfer.expectedArrivalOn;
        return transfer.changeExpectedArrival(command.expectedArrivalOn)
          ? { from, to: transfer.expectedArrivalOn }
          : null;
      },
    );
  }
}
