import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { DomainEventPublisher } from "../../../../platform/events/domain-event-publisher.js";
import { Clock } from "../../../../platform/time/clock.js";
import { InvoicePrefixTakenError } from "../../domain/errors/invoice-errors.js";
import { InvoicePrefixSetEvent } from "../../domain/events/legal-entity.events.js";
import { InvoiceIssuerSettingsRepository } from "../../domain/ports/invoice-issuer-settings.repository.js";
import { PrintableIdentity } from "../../../../legal-entities/channels/readings/printable-identity.js";
import { InvoicePrefix } from "../../domain/value-objects/invoice-prefix.js";
import { loadIssuerOrFail } from "../entity-settings-support.js";
import { identityOrFail } from "../legal-entity-support.js";
import { SetInvoicePrefixCommand } from "./legal-entity-commands.js";

/**
 * Pose le préfixe de numéro des factures de l'entité (plan
 * `plan-zero-faille.md`, F14, lot ZA).
 *
 * L'agrégat refuse un changement après la première pièce ; l'unicité entre
 * entités est une question sur l'ensemble, posée ici au dépôt pour refuser
 * avec un nom. La base tient les deux pour qui passerait entre la lecture et
 * l'écriture (index unique, déclencheur `invoice_issuer_prefix_frozen`).
 * Une saisie rejouée n'écrit rien.
 *
 * @throws {InvalidInvoicePrefixError} autre chose que 2 à 6 lettres.
 * @throws {InvoicePrefixIsFrozenError} l'entité a déjà émis.
 * @throws {InvoicePrefixTakenError} une autre entité le porte.
 */
@CommandHandler(SetInvoicePrefixCommand)
export class SetInvoicePrefixHandler implements ICommandHandler<SetInvoicePrefixCommand, void> {
  constructor(
    private readonly entities: PrintableIdentity,
    private readonly issuers: InvoiceIssuerSettingsRepository,
    private readonly clock: Clock,
    private readonly events: DomainEventPublisher,
    private readonly uow: UnitOfWork,
  ) {}

  async execute(command: SetInvoicePrefixCommand): Promise<void> {
    const prefix = InvoicePrefix.create(command.prefix);
    const entity = await identityOrFail(this.entities, command.legalEntityId);
    const issuer = await loadIssuerOrFail(this.issuers, command.legalEntityId);
    const before = issuer.invoicePrefix?.value ?? null;
    if (!issuer.setInvoicePrefix(prefix, entity.name)) {
      return;
    }
    const holderId = await this.issuers.prefixHolder(prefix.value, entity.id);
    if (holderId !== null) {
      const holder = await this.entities.of(holderId);
      throw new InvoicePrefixTakenError(prefix.value, holder?.name ?? holderId);
    }
    const at = this.clock.now();
    await this.uow.run(async () => {
      await this.issuers.save(issuer);
      await this.events.publishTraced(
        new InvoicePrefixSetEvent({ id: entity.id, name: entity.name }, at, before, prefix.value),
      );
    });
  }
}
