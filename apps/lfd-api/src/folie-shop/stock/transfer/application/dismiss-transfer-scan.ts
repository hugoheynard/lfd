import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { Clock } from "../../../../platform/time/clock.js";
import type { ScanPhase } from "../domain/entities/transfer-state.js";
import { TransferRepository } from "../domain/ports/transfer.repository.js";
import { TRANSFER_FACTS } from "../domain/transfer-facts.js";
import { mutateTransfer } from "./transfer-support.js";

export class DismissTransferScanCommand {
  constructor(
    readonly transferId: string,
    readonly phase: ScanPhase,
    readonly scanId: string,
  ) {}
}

/**
 * Écarte une lecture mise de côté : la pièce a été saisie à la main, ou il n'y en
 * avait pas. La lecture reste écrite.
 */
@CommandHandler(DismissTransferScanCommand)
export class DismissTransferScanHandler implements ICommandHandler<
  DismissTransferScanCommand,
  void
> {
  constructor(
    private readonly transfers: TransferRepository,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  execute(command: DismissTransferScanCommand): Promise<void> {
    return mutateTransfer(
      { transfers: this.transfers, journal: this.journal, uow: this.uow },
      command.transferId,
      TRANSFER_FACTS.scanDismissed,
      (transfer) => {
        const { scanId, code } = transfer.dismissScan(
          command.phase,
          command.scanId,
          this.clock.now(),
        );
        return { scanId, scannedCode: code };
      },
    );
  }
}
