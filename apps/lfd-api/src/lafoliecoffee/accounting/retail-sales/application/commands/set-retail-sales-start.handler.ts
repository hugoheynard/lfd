import { instantToLocal } from "@lfd/contracts";
import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { EntityNames } from "../../../../../legal-entities/channels/readings/index.js";
import { UnitOfWork } from "../../../../../platform/database/unit-of-work.js";
import { DomainEventPublisher } from "../../../../../platform/events/domain-event-publisher.js";
import { intentSubject } from "../../../../../platform/intent/intent-subject.js";
import {
  NOTHING_TO_REPLAY,
  OncePerIntent,
} from "../../../../../platform/intent/once-per-intent.js";
import { Clock } from "../../../../../platform/time/clock.js";
import { LegalEntityNotFoundError } from "../../../domain/errors/accounting-errors.js";
import { RetailSalesStartSetEvent } from "../../domain/events/retail-sale-facts.js";
import {
  RetailSalesStartConditionsReader,
  RetailSalesStartRepository,
} from "../../domain/ports/retail-sales-start.repository.js";
import { SetRetailSalesStartCommand } from "./set-retail-sales-start.command.js";

/** Le nom stable du geste, dans le registre des intentions. */
const SET_GESTURE = "accounting.set-retail-sales-start";

/**
 * **Pose la date de départ des ventes aux particuliers d'une société.** La
 * ligne est verrouillée avant de chercher une vente : aucune ne s'enregistre
 * entre la question et l'écriture. Une date inchangée n'écrit rien.
 *
 * @throws {LegalEntityNotFoundError}
 * @throws {RetailSalesStartLockedError}
 * @throws {RetailSalesStartNeedsLedgerExportError}
 * @throws {RetailSalesStartInThePastError}
 */
@CommandHandler(SetRetailSalesStartCommand)
export class SetRetailSalesStartHandler implements ICommandHandler<
  SetRetailSalesStartCommand,
  void
> {
  constructor(
    private readonly starts: RetailSalesStartRepository,
    private readonly conditions: RetailSalesStartConditionsReader,
    private readonly entities: EntityNames,
    private readonly events: DomainEventPublisher,
    private readonly uow: UnitOfWork,
    private readonly intents: OncePerIntent,
    private readonly clock: Clock,
  ) {}

  execute(command: SetRetailSalesStartCommand): Promise<void> {
    return this.intents.runSealed(
      {
        actorId: command.staffId,
        key: command.intentKey,
        gesture: SET_GESTURE,
        subject: intentSubject(command.legalEntityId, command.startsOn),
      },
      NOTHING_TO_REPLAY,
      (seal) => this.set(command, seal),
    );
  }

  private async set(command: SetRetailSalesStartCommand, seal: () => Promise<void>): Promise<void> {
    const { legalEntityId, startsOn, staffId } = command;
    const entityName = (await this.entities.namesOf([legalEntityId])).get(legalEntityId);
    if (entityName === undefined) {
      throw new LegalEntityNotFoundError(legalEntityId);
    }
    const at = this.clock.now();
    await this.uow.run(async () => {
      const start = await this.starts.loadForChange(legalEntityId);
      const changed = start.moveTo(startsOn, {
        entityName,
        today: instantToLocal(at).day,
        hasSale: await this.conditions.hasSale(legalEntityId),
        hasLedgerExport: await this.conditions.hasLedgerExport(legalEntityId),
      });
      if (changed) {
        await this.starts.save(start, { staffId, at });
        await this.events.publishTraced(
          new RetailSalesStartSetEvent(legalEntityId, entityName, startsOn),
        );
      }
      await seal();
    });
  }
}
