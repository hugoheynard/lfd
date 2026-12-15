import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { StockLocationRepository } from "../../location/domain/ports/stock-location.repository.js";
import type { TransferPick } from "../domain/entities/transfer-state.js";
import { TransferRepository } from "../domain/ports/transfer.repository.js";
import { TRANSFER_FACTS } from "../domain/transfer-facts.js";
import { mutateTransfer, assertPickedFrom } from "./transfer-support.js";

export class SetTransferPicksCommand {
  constructor(
    readonly transferId: string,
    readonly picks: readonly TransferPick[],
  ) {}
}

/**
 * Pose à la main ce qui est pris, adresse par adresse ; c'est aussi le geste qui
 * valide la répartition proposée (`plan-stock.md`, § 5.7). Les adresses non citées
 * ne bougent pas, et zéro efface.
 */
@CommandHandler(SetTransferPicksCommand)
export class SetTransferPicksHandler implements ICommandHandler<SetTransferPicksCommand, void> {
  constructor(
    private readonly transfers: TransferRepository,
    private readonly locations: StockLocationRepository,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
  ) {}

  execute(command: SetTransferPicksCommand): Promise<void> {
    return mutateTransfer(
      { transfers: this.transfers, journal: this.journal, uow: this.uow },
      command.transferId,
      TRANSFER_FACTS.picksSet,
      async (transfer) => {
        const taken = command.picks.filter((pick) => pick.quantity > 0);
        await assertPickedFrom(
          this.locations,
          transfer.originId,
          taken.map((pick) => pick.binId),
        );
        return transfer.setPicks(command.picks)
          ? { pieces: transfer.picks.reduce((sum, pick) => sum + pick.quantity, 0) }
          : null;
      },
    );
  }
}
