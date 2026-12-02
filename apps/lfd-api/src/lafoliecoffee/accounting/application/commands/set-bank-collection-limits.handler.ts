import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { DomainEventPublisher } from "../../../../platform/events/domain-event-publisher.js";
import { Clock } from "../../../../platform/time/clock.js";
import { BankCollectionLimitsSetEvent } from "../../domain/events/legal-entity.events.js";
import { EntityCollectionSettingsRepository } from "../../domain/ports/entity-collection-settings.repository.js";
import { PrintableIdentity } from "../../../../legal-entities/channels/readings/printable-identity.js";
import { loadCollectionSettingsOrFail } from "../entity-settings-support.js";
import { identityOrFail } from "../legal-entity-support.js";
import { SetBankCollectionLimitsCommand } from "./legal-entity-commands.js";

/**
 * Règle les plafonds de la banque d'une entité, pour un schéma.
 *
 * La forme des montants est refusée par l'agrégat ; ce handler charge,
 * appelle, sauve et journalise — seulement si quelque chose a changé. Aucun
 * plafond ne bloque rien : ils n'avertissent qu'à la lecture de la procédure
 * (PL2, décision Q1 du 2026-10-24).
 */
@CommandHandler(SetBankCollectionLimitsCommand)
export class SetBankCollectionLimitsHandler implements ICommandHandler<
  SetBankCollectionLimitsCommand,
  void
> {
  constructor(
    private readonly entities: PrintableIdentity,
    private readonly collectionSettings: EntityCollectionSettingsRepository,
    private readonly clock: Clock,
    private readonly events: DomainEventPublisher,
    private readonly uow: UnitOfWork,
  ) {}

  async execute(command: SetBankCollectionLimitsCommand): Promise<void> {
    const entity = await identityOrFail(this.entities, command.legalEntityId);
    const settings = await loadCollectionSettingsOrFail(
      this.collectionSettings,
      command.legalEntityId,
    );
    const { scheme, perDebitCents, perRemittanceCents, monthlyCents } = command.payload;
    const changed = settings.setBankCollectionLimits(scheme, {
      perDebitCents,
      perRemittanceCents,
      monthlyCents,
    });
    if (!changed) {
      return;
    }
    const at = this.clock.now();
    const limits = settings.bankCollectionLimits(scheme);
    await this.uow.run(async () => {
      await this.collectionSettings.save(settings);
      await this.events.publishTraced(
        new BankCollectionLimitsSetEvent({ id: entity.id, name: entity.name }, at, scheme, {
          perDebitCents: limits.perDebitCents,
          perRemittanceCents: limits.perRemittanceCents,
          monthlyCents: limits.monthlyCents,
        }),
      );
    });
  }
}
