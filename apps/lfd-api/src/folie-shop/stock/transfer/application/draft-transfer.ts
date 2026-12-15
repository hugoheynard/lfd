import { instantToLocal } from "@lfd/contracts";
import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { intentSubject } from "../../../../platform/intent/intent-subject.js";
import { CREATED_ID_REPLAY, OncePerIntent } from "../../../../platform/intent/once-per-intent.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { Clock } from "../../../../platform/time/clock.js";
import { requireLocation } from "../../location/application/location-support.js";
import { StockLocationRepository } from "../../location/domain/ports/stock-location.repository.js";
import { Transfer } from "../domain/entities/transfer.js";
import { TransferNumbering } from "../domain/ports/transfer-numbering.js";
import { TransferRepository } from "../domain/ports/transfer.repository.js";
import { TRANSFER_FACTS } from "../domain/transfer-facts.js";
import { transferReference } from "../domain/value-objects/transfer-values.js";
import { saveTransfer } from "./transfer-support.js";

export interface DraftTransferPayload {
  readonly originLocationId: string;
  readonly destinationLocationId: string;
  readonly expectedArrivalOn: string | null;
  readonly lines: readonly { readonly sku: string; readonly quantity: number }[];
}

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
  ) {}

  execute(command: DraftTransferCommand): Promise<string> {
    return this.intents.runSealed(
      {
        actorId: command.staffUserId,
        key: command.intentKey,
        gesture: "folie-shop.stock-transfer.draft",
        subject: intentSubject("folie-shop-stock-transfer", command.payload),
      },
      CREATED_ID_REPLAY,
      (seal) => this.uow.run(() => this.draft(command.payload, seal)),
    );
  }

  private async draft(
    payload: DraftTransferPayload,
    seal: (id: string) => Promise<void>,
  ): Promise<string> {
    const origin = await requireLocation(this.locations, payload.originLocationId);
    const destination = await requireLocation(this.locations, payload.destinationLocationId);
    const draftedAt = this.clock.now();
    const year = Number(instantToLocal(draftedAt).day.slice(0, 4));
    const transfer = Transfer.draft({
      id: this.ids.next(),
      reference: transferReference(year, await this.numbering.next(year)),
      origin,
      destination,
      expectedArrivalOn: payload.expectedArrivalOn,
      lines: payload.lines,
      draftedAt,
    });
    await saveTransfer(
      { transfers: this.transfers, journal: this.journal },
      transfer,
      TRANSFER_FACTS.drafted,
      {
        originLocationId: origin.id,
        origin: origin.name,
        destinationLocationId: destination.id,
        destination: destination.name,
        expectedArrivalOn: transfer.expectedArrivalOn,
        lines: transfer.lines.map(({ sku, quantity }) => ({ sku, quantity })),
      },
    );
    await seal(transfer.id);
    return transfer.id;
  }
}
