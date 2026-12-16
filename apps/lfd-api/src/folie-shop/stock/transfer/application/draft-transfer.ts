import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { intentSubject } from "../../../../platform/intent/intent-subject.js";
import { CREATED_ID_REPLAY, OncePerIntent } from "../../../../platform/intent/once-per-intent.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { Clock } from "../../../../platform/time/clock.js";
import { VirtualKitsReader } from "../../channels/virtual-kits.reader.js";
import { StockLocationRepository } from "../../location/domain/ports/stock-location.repository.js";
import { TransferNumbering } from "../domain/ports/transfer-numbering.js";
import { TransferRepository } from "../domain/ports/transfer.repository.js";
import { draftTransfer, type DraftTransferPayload } from "./transfer-drafter.js";

export type { DraftTransferPayload } from "./transfer-drafter.js";

export class DraftTransferCommand {
  constructor(
    readonly payload: DraftTransferPayload,
    readonly staffUserId: string,
    readonly intentKey: string,
  ) {}
}

/**
 * Ouvre un transfert en brouillon, et rend son identifiant (`plan-stock.md`,
 * § 5.7). Rien n'est réservé : un SKU sans stock se verra à la préparation.
 */
@CommandHandler(DraftTransferCommand)
export class DraftTransferHandler implements ICommandHandler<DraftTransferCommand, string> {
  constructor(
    private readonly transfers: TransferRepository,
    private readonly locations: StockLocationRepository,
    private readonly numbering: TransferNumbering,
    private readonly journal: Journal,
    private readonly uow: UnitOfWork,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
    private readonly intents: OncePerIntent,
    private readonly kits: VirtualKitsReader,
  ) {}

  execute({ payload, staffUserId, intentKey }: DraftTransferCommand): Promise<string> {
    const { transfers, locations, numbering, journal, ids, clock, kits } = this;
    return this.intents.runSealed(
      {
        actorId: staffUserId,
        key: intentKey,
        gesture: "folie-shop.stock-transfer.draft",
        subject: intentSubject("folie-shop-stock-transfer", payload),
      },
      CREATED_ID_REPLAY,
      (seal) =>
        this.uow.run(async () => {
          const ports = { transfers, locations, numbering, journal, ids, clock, kits };
          const id = await draftTransfer(ports, payload);
          await seal(id);
          return id;
        }),
    );
  }
}
