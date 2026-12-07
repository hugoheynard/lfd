import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { DomainEventPublisher } from "../../../../platform/events/domain-event-publisher.js";
import { intentSubject } from "../../../../platform/intent/intent-subject.js";
import { NOTHING_TO_REPLAY, OncePerIntent } from "../../../../platform/intent/once-per-intent.js";
import { Clock } from "../../../../platform/time/clock.js";
import { PrintableIdentity } from "../../../../legal-entities/channels/readings/printable-identity.js";
import { AutoInvoicingChangedEvent } from "../../domain/events/auto-invoicing-changed.event.js";
import { EntityInvoicingSettingsRepository } from "../../domain/ports/entity-invoicing-settings.repository.js";
import { identityOrFail } from "../legal-entity-support.js";
import { SetAutoInvoicingCommand } from "./set-auto-invoicing.command.js";

/**
 * Allume ou éteint l'émission automatique des factures de l'entité.
 *
 * Sous la clé d'intention de l'écran : la même requête rejouée ne refait rien,
 * même si quelqu'un a basculé dans l'autre sens entre-temps. Rien n'est écrit
 * ni journalisé quand l'état ne change pas — rallumer un réglage allumé ne
 * déplace pas son instant d'allumage. Aucune migration ne l'allume.
 *
 * @throws {LegalEntityNotFoundError} l'entité n'existe pas.
 * @throws {AutoInvoicingChangedConcurrentlyError} une autre bascule s'est croisée avec celle-ci.
 */
@CommandHandler(SetAutoInvoicingCommand)
export class SetAutoInvoicingHandler implements ICommandHandler<SetAutoInvoicingCommand, void> {
  constructor(
    private readonly entities: PrintableIdentity,
    private readonly invoicingSettings: EntityInvoicingSettingsRepository,
    private readonly clock: Clock,
    private readonly events: DomainEventPublisher,
    private readonly uow: UnitOfWork,
    private readonly intents: OncePerIntent,
  ) {}

  execute(command: SetAutoInvoicingCommand): Promise<void> {
    return this.intents.runSealed(
      {
        actorId: command.staffUserId,
        key: command.intentKey,
        gesture: "accounting.set-auto-invoicing",
        subject: intentSubject(command.legalEntityId, command.enabled),
      },
      NOTHING_TO_REPLAY,
      (seal) => this.toggle(command, seal),
    );
  }

  private async toggle(
    command: SetAutoInvoicingCommand,
    seal: (result: void) => Promise<void>,
  ): Promise<void> {
    const entity = await identityOrFail(this.entities, command.legalEntityId);
    const settings = await this.invoicingSettings.load(command.legalEntityId);
    const at = this.clock.now();
    const changed = command.enabled
      ? settings.enableAutoInvoicing(at)
      : settings.disableAutoInvoicing();
    if (!changed) {
      return;
    }
    await this.uow.run(async () => {
      await this.invoicingSettings.save(settings);
      await this.events.publishTraced(
        new AutoInvoicingChangedEvent(
          { id: entity.id, name: entity.name },
          at,
          settings.autoInvoicingSince,
        ),
      );
      await seal(undefined);
    });
  }
}
