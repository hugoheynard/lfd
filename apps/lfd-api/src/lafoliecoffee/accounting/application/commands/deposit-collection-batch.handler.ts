import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { DomainEventPublisher } from "../../../../platform/events/domain-event-publisher.js";
import { Clock } from "../../../../platform/time/clock.js";
import { CollectionBatchDepositedEvent } from "../../domain/events/collection.events.js";
import { BatchNoticeStatesReader } from "../../domain/ports/batch-notice-states.reader.js";
import { CancelledOrdersReader } from "../../domain/ports/cancelled-orders.reader.js";
import { CollectionBatchLock } from "../../domain/ports/collection-batch-lock.js";
import { CollectionBatchRepository } from "../../domain/ports/collection-batch.repository.js";
import { LegalEntityReader } from "../../domain/ports/legal-entity.reader.js";
import { MandateRecheckReader } from "../../domain/ports/mandate-recheck.reader.js";
import { OrderCollectionRepository } from "../../domain/ports/order-collection.repository.js";
import { depositLockedBatch, type BatchDepositPorts } from "../collection-batch-deposit.js";
import { batchEntity, loadBatchOrFail } from "../collection-batch-support.js";
import { DepositCollectionBatchCommand } from "./deposit-collection-batch.command.js";

/**
 * **Marque un lot déposé** (plan §2, §3, P2).
 *
 * Avant, il RELIT le monde : chaque mandat figé est-il encore actif, sur le
 * même compte ? Chaque commande est-elle encore vivante ? Le moindre écart
 * refuse, en nommant la société ou la commande — le lot s'annule alors et se
 * reconstitue. Un fichier déposé qui ne correspond plus à la réalité serait un
 * prélèvement sous un mandat révoqué, ou d'une commande qui n'a rien produit.
 *
 * Et l'avis de prélèvement de chaque ligne doit être PARTI (PA2) : en file
 * ne suffit pas, le refus nomme les payeurs en défaut.
 *
 * Après : le lot est `deposited`, ses commandes `collected`.
 *
 * Sous le verrou du lot (revue du 2026-10-23) : sans lui, une annulation
 * simultanée lisait le même lot `constituted`, et la dernière écriture
 * gagnait — un lot annulé dont les commandes étaient `collected`.
 */
@CommandHandler(DepositCollectionBatchCommand)
export class DepositCollectionBatchHandler implements ICommandHandler<
  DepositCollectionBatchCommand,
  void
> {
  constructor(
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

  async execute(command: DepositCollectionBatchCommand): Promise<void> {
    const at = this.clock.now();
    await this.uow.run(async () => {
      // Le verrou AVANT la lecture, comme le rejet : un dépôt et une annulation
      // simultanés se sérialisent, et le second lit ce que le premier a écrit.
      await this.lock.lock(command.batchId);
      const batch = await loadBatchOrFail(this.batches, command.batchId);
      await depositLockedBatch(this.depositPorts(), batch, at, (problems, notices) => {
        batch.markDeposited({ at, staffId: command.staffUserId }, problems, notices);
      });
      const entity = await batchEntity(this.entities, batch);
      await this.events.publishTraced(new CollectionBatchDepositedEvent(batch, entity, at));
    });
  }

  private depositPorts(): BatchDepositPorts {
    const { batches, orders, mandates, cancelled, notices } = this;
    return { batches, orders, mandates, cancelled, notices };
  }
}
