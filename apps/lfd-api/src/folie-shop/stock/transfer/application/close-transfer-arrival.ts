import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { ApprovalThresholdRepository } from "../../approval/domain/ports/approval-threshold.repository.js";
import { SourceMovementsReader } from "../../ledger/domain/ports/source-movements.reader.js";
import { StockBell } from "../../shared/application/stock-bell.js";
import { TransferRepository } from "../domain/ports/transfer.repository.js";
import { TRANSFER_SOURCE_TYPE } from "../domain/services/transfer-posting.js";
import { ReceiveTransferCommand, ReceiveTransferHandler } from "./receive-transfer.js";
import { requireTransfer, TRANSFER_TIMEOUT_MS } from "./transfer-support.js";

export class CloseTransferArrivalCommand {
  constructor(
    readonly transferId: string,
    /** `null` : l'adresse de naissance de la destination. */
    readonly binId: string | null,
    readonly everythingLost: boolean,
  ) {}
}

/**
 * **Réceptionne un transfert, et prévient d'une grosse perte** (`plan-stock.md`,
 * § 5.8). Une perte en route est un constat : elle s'écrit sans approbation.
 * Au-dessus du seuil, la cloche prévient qui répond de la valeur du stock ; ce
 * qu'elle a valu se lit au registre, qui vient de l'écrire.
 *
 * @sans-journal la réception s'inscrit elle-même au journal
 * (`folie_shop_transfer.received`) ; ce geste n'y ajoute qu'un avis.
 */
@CommandHandler(CloseTransferArrivalCommand)
export class CloseTransferArrivalHandler implements ICommandHandler<
  CloseTransferArrivalCommand,
  void
> {
  constructor(
    private readonly arrival: ReceiveTransferHandler,
    private readonly transfers: TransferRepository,
    private readonly movements: SourceMovementsReader,
    private readonly thresholds: ApprovalThresholdRepository,
    private readonly bell: StockBell,
    private readonly uow: UnitOfWork,
  ) {}

  async execute(command: CloseTransferArrivalCommand): Promise<void> {
    const { transferId, binId, everythingLost } = command;
    await this.uow.run(
      async () => {
        await this.arrival.execute(new ReceiveTransferCommand(transferId, binId, everythingLost));
        const losses = (
          await this.movements.of({ type: TRANSFER_SOURCE_TYPE, id: transferId })
        ).filter((leg) => leg.reason === "write_off");
        const threshold = await this.thresholds.load();
        const lost = losses.map((leg) => leg.valueMillicents);
        if (losses.length === 0 || !threshold.requiresApprovalOf(lost)) {
          return;
        }
        const { reference } = await requireTransfer(this.transfers, transferId);
        this.bell.transferLoss({
          ...{ id: transferId, reference },
          pieces: losses.reduce((sum, leg) => sum - leg.delta, 0),
        });
      },
      { timeoutMs: TRANSFER_TIMEOUT_MS },
    );
  }
}
