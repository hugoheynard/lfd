import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { DomainEventPublisher } from "../../../../platform/events/domain-event-publisher.js";
import { Clock } from "../../../../platform/time/clock.js";
import type { CollectionBatch } from "../../domain/entities/collection-batch.js";
import { CollectionBatchNeverSentEvent } from "../../domain/events/collection.events.js";
import { BillingStatementRepository } from "../../domain/ports/billing-statement.repository.js";
import { CollectionBatchAttestationsReader } from "../../domain/ports/collection-batch-attestations.reader.js";
import { CollectionBatchLock } from "../../domain/ports/collection-batch-lock.js";
import { CollectionBatchRepository } from "../../domain/ports/collection-batch.repository.js";
import { LegalEntityReader } from "../../domain/ports/legal-entity.reader.js";
import { LineCollections } from "../../domain/ports/line-collections.js";
import { ReturnableLinesReader } from "../../domain/ports/returnable-lines.reader.js";
import { standingAttestationOf } from "../../domain/services/collection-batch-attestations.js";
import {
  releaseBatch,
  releasedOrderCount,
  saveReleaseAndPublish,
} from "../collection-batch-release.js";
import { loadBatchOrFail } from "../collection-batch-support.js";
import { DeclareCollectionBatchNeverSentCommand } from "./declare-collection-batch-never-sent.command.js";

/**
 * **« Je ne l'ai pas envoyé »** (`plan-procedure-simplifiee.md`, § 2.4). Le même
 * ordre que le rejet par la banque : le verrou du lot avant toute lecture, le
 * lot écrit AVANT ses arrêtés (la base n'annule que ceux d'un lot terminé),
 * puis ses commandes rendues à prélever, sous un autre lot.
 *
 * Deux preuves du contraire refusent, lues sous le verrou : un retour de la
 * banque, ou la remise attestée signée.
 */
@CommandHandler(DeclareCollectionBatchNeverSentCommand)
export class DeclareCollectionBatchNeverSentHandler implements ICommandHandler<
  DeclareCollectionBatchNeverSentCommand,
  void
> {
  constructor(
    private readonly lock: CollectionBatchLock,
    private readonly batches: CollectionBatchRepository,
    private readonly returns: ReturnableLinesReader,
    private readonly attestations: CollectionBatchAttestationsReader,
    private readonly orders: LineCollections,
    private readonly statements: BillingStatementRepository,
    private readonly entities: LegalEntityReader,
    private readonly clock: Clock,
    private readonly events: DomainEventPublisher,
    private readonly uow: UnitOfWork,
  ) {}

  async execute(command: DeclareCollectionBatchNeverSentCommand): Promise<void> {
    const at = this.clock.now();
    await this.uow.run(async () => {
      await this.lock.lock(command.batchId);
      const batch = await loadBatchOrFail(this.batches, command.batchId);
      batch.declareNeverSent(
        { at, staffId: command.staffUserId },
        await this.returnedDebtors(batch),
        await this.remittanceSigned(batch.id),
      );
      await this.batches.save(batch);
      const { statements, orders, entities, events } = this;
      const ports = { statements, orders, entities, events };
      const release = await releaseBatch(ports, batch, "releaseRejected", at);
      await saveReleaseAndPublish(
        ports,
        batch,
        release,
        (entity) =>
          new CollectionBatchNeverSentEvent(batch, entity, at, releasedOrderCount(release)),
        at,
      );
    });
  }

  /** Les payeurs dont la ligne est revenue de la banque. */
  private async returnedDebtors({ lines }: CollectionBatch): Promise<readonly string[]> {
    const returned = await this.returns.alreadyReturned(lines.map((line) => line.endToEndId));
    return lines.filter((line) => returned.has(line.endToEndId)).map((line) => line.debtorName);
  }

  private async remittanceSigned(batchId: string): Promise<boolean> {
    const lines = await this.attestations.ofBatches([batchId]);
    return standingAttestationOf(lines, "remittance_signed") !== null;
  }
}
