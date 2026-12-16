import { instantToLocal } from "@lfd/contracts";
import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { DomainEventPublisher } from "../../../../platform/events/domain-event-publisher.js";
import { Clock } from "../../../../platform/time/clock.js";
import { NoBatchToSendError } from "../../domain/errors/collection-sending-errors.js";
import {
  CollectionBatchDepositedEvent,
  CollectionBatchDownloadedEvent,
} from "../../domain/events/collection.events.js";
import { BatchNoticeStatesReader } from "../../domain/ports/batch-notice-states.reader.js";
import { CancelledOrdersReader } from "../../domain/ports/cancelled-orders.reader.js";
import { ClosureBatchesReader } from "../../domain/ports/closure-batches.reader.js";
import { CollectionBatchLock } from "../../domain/ports/collection-batch-lock.js";
import { CollectionBatchRepository } from "../../domain/ports/collection-batch.repository.js";
import { LegalEntityReader } from "../../domain/ports/legal-entity.reader.js";
import { MandateRecheckReader } from "../../domain/ports/mandate-recheck.reader.js";
import { OrderCollectionRepository } from "../../domain/ports/order-collection.repository.js";
import { constitutedBatchIds } from "../closure-batch-ids.js";
import { depositLockedBatch, type BatchDepositPorts } from "../collection-batch-deposit.js";
import { batchEntity, loadBatchOrFail } from "../collection-batch-support.js";
import { SendCollectionBatchesCommand } from "./send-collection-batches.command.js";

/**
 * **Télécharger vaut envoi** (`plan-procedure-simplifiee.md`, § 2.4) : tous les
 * fichiers prêts d'une clôture — B2B et CORE — passent déposés dans UNE
 * transaction. Un seul refus, et aucun ne part : la comptabilité ne se retrouve
 * jamais avec la moitié d'une clôture à la banque.
 *
 * Les lots se verrouillent dans l'ordre de leurs identifiants : deux envois
 * simultanés se suivent au lieu de se bloquer l'un l'autre, et le second lit
 * des lots déjà déposés.
 */
@CommandHandler(SendCollectionBatchesCommand)
export class SendCollectionBatchesHandler implements ICommandHandler<
  SendCollectionBatchesCommand,
  void
> {
  constructor(
    private readonly closures: ClosureBatchesReader,
    private readonly lock: CollectionBatchLock,
    private readonly batches: CollectionBatchRepository,
    private readonly orders: OrderCollectionRepository,
    private readonly mandates: MandateRecheckReader,
    private readonly cancelled: CancelledOrdersReader,
    private readonly notices: BatchNoticeStatesReader,
    private readonly entities: LegalEntityReader,
    private readonly clock: Clock,
    private readonly events: DomainEventPublisher,
    private readonly uow: UnitOfWork,
  ) {}

  /** @throws {NoBatchToSendError} aucun fichier prêt pour cette clôture. */
  async execute(command: SendCollectionBatchesCommand): Promise<void> {
    const at = this.clock.now();
    await this.uow.run(async () => {
      const ids = await constitutedBatchIds(this.closures, command.legalEntityId, command.closesAt);
      if (ids.length === 0) {
        throw new NoBatchToSendError(command.closesAt);
      }
      for (const id of ids) {
        await this.lock.lock(id);
      }
      for (const id of ids) {
        await this.send(id, command.staffUserId, at);
      }
    });
  }

  private async send(batchId: string, staffId: string, at: Date): Promise<void> {
    const batch = await loadBatchOrFail(this.batches, batchId);
    const today = instantToLocal(at).day;
    await depositLockedBatch(this.depositPorts(), batch, at, (problems, notices) => {
      batch.send({ at, staffId }, problems, notices, today);
    });
    const entity = await batchEntity(this.entities, batch);
    await this.events.publishTraced(new CollectionBatchDownloadedEvent(batch, entity, at));
    await this.events.publishTraced(new CollectionBatchDepositedEvent(batch, entity, at));
  }

  private depositPorts(): BatchDepositPorts {
    const { batches, orders, mandates, cancelled, notices } = this;
    return { batches, orders, mandates, cancelled, notices };
  }
}
