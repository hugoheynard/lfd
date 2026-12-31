import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { EntityNames } from "../../../../../legal-entities/channels/readings/index.js";
import { UnitOfWork } from "../../../../../platform/database/unit-of-work.js";
import { DomainEventPublisher } from "../../../../../platform/events/domain-event-publisher.js";
import { Clock } from "../../../../../platform/time/clock.js";
import { LegalEntityNotFoundError } from "../../../domain/errors/accounting-errors.js";
import { ManualInvoiceSettingsChangedEvent } from "../../domain/events/manual-invoice-settings-changed.event.js";
import {
  ManualInvoiceSettingsReader,
  ManualInvoiceSettingsRepository,
} from "../../domain/ports/manual-invoice-settings.repository.js";
import {
  enteredManualInvoiceSettings,
  type ManualInvoiceSettings,
} from "../../domain/value-objects/manual-invoice-settings.js";
import { SaveManualInvoiceSettingsCommand } from "./save-manual-invoice-settings.command.js";

function sameSettings(left: ManualInvoiceSettings, right: ManualInvoiceSettings): boolean {
  return (
    left.paymentDueDays === right.paymentDueDays &&
    left.defaultPaymentChoice === right.defaultPaymentChoice &&
    left.quoteValidityDays === right.quoteValidityDays &&
    left.sundryCustomersLedgerCode === right.sundryCustomersLedgerCode &&
    left.noticeSending === right.noticeSending &&
    left.directDebitOpen === right.directDebitOpen
  );
}

/**
 * **Règle la facture libre d'une société** (`plan-facture-libre.md`,
 * § 2.6 ter, § 2.10) : délai d'échéance, moyen proposé, validité d'un
 * devis, code « clients divers », envoi des factures (automatique ou
 * manuel) et prélèvement ouvert ou non (l'un et l'autre, absents de la
 * saisie, restent ceux en place). Des défauts : une
 * facture émise garde son échéance et sa retenue. Les réglages et leur fait au journal partent dans une
 * transaction ; des valeurs inchangées n'écrivent rien.
 *
 * @throws {LegalEntityNotFoundError}
 * @throws {InvalidManualInvoicingReferenceError} un délai hors bornes.
 * @throws {InvalidLedgerCodeError} un code « clients divers » hors de la forme `C…`.
 * @throws {ReservedLedgerCodeError} le code des ventes aux particuliers.
 */
@CommandHandler(SaveManualInvoiceSettingsCommand)
export class SaveManualInvoiceSettingsHandler implements ICommandHandler<
  SaveManualInvoiceSettingsCommand,
  void
> {
  constructor(
    private readonly current: ManualInvoiceSettingsReader,
    private readonly settings: ManualInvoiceSettingsRepository,
    private readonly entities: EntityNames,
    private readonly events: DomainEventPublisher,
    private readonly uow: UnitOfWork,
    private readonly clock: Clock,
  ) {}

  async execute(command: SaveManualInvoiceSettingsCommand): Promise<void> {
    const { legalEntityId } = command;
    const entityName = (await this.entities.namesOf([legalEntityId])).get(legalEntityId);
    if (entityName === undefined) {
      throw new LegalEntityNotFoundError(legalEntityId);
    }
    const at = this.clock.now();
    await this.uow.run(async () => {
      const current = await this.current.of(legalEntityId);
      const { noticeSending, directDebitOpen, ...payload } = command.payload;
      const next = enteredManualInvoiceSettings({
        legalEntityId,
        ...payload,
        noticeSending: noticeSending ?? current.noticeSending,
        directDebitOpen: directDebitOpen ?? current.directDebitOpen,
      });
      if (sameSettings(current, next)) {
        return;
      }
      await this.settings.save(next, { staffId: command.staffId, at });
      await this.events.publishTraced(new ManualInvoiceSettingsChangedEvent(next, entityName, at));
    });
  }
}
