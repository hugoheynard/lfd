import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { OncePerIntent } from "../../../../platform/intent/once-per-intent.js";
import { intentSubject } from "../../../../platform/intent/intent-subject.js";
import { LegalEntities } from "../../../../legal-entities/channels/gestures/legal-entities.js";
import { EntityCollectionSettings } from "../../domain/entities/entity-collection-settings.js";
import { InvoiceIssuerSettings } from "../../../../invoicing/issuer/domain/entities/invoice-issuer-settings.js";
import { EntityCollectionSettingsRepository } from "../../domain/ports/entity-collection-settings.repository.js";
import { InvoiceIssuerSettingsRepository } from "../../../../invoicing/issuer/domain/ports/invoice-issuer-settings.repository.js";
import { CREATED_ID_REPLAY } from "../created-id-replay.js";
import { DeclareLegalEntityCommand } from "./legal-entity-commands.js";

/**
 * Déclare une entité émettrice : la société, sa facturation et les réglages de
 * son prélèvement — **trois lignes, une transaction**
 * (`plan-legal-entities.md`, § 9 bis a).
 *
 * La société est déclarée par son bloc (`LegalEntities.declare`, dans cette
 * unité de travail : identité validée, identifiant frappé, fait
 * `legal_entity.declared`) ; l'application y ajoute ce qui est à elle, avec
 * les défauts que portent `InvoiceIssuerSettings.openFor` et
 * `EntityCollectionSettings.openFor`. Une entité sans ses réglages n'aurait ni
 * préfixe ni instantané de créancier.
 *
 * **Une fois par intention** : sujet, le SIREN déclaré. L'index unique du
 * SIREN refuse déjà une seconde entité, mais un double clic lisait ce refus
 * (409) après un succès ; la même clé rend la première, scellée avec elle.
 */
@CommandHandler(DeclareLegalEntityCommand)
export class DeclareLegalEntityHandler implements ICommandHandler<
  DeclareLegalEntityCommand,
  string
> {
  constructor(
    private readonly entities: LegalEntities,
    private readonly issuers: InvoiceIssuerSettingsRepository,
    private readonly collectionSettings: EntityCollectionSettingsRepository,
    private readonly uow: UnitOfWork,
    private readonly intents: OncePerIntent,
  ) {}

  execute(command: DeclareLegalEntityCommand): Promise<string> {
    return this.intents.runSealed(
      {
        actorId: command.staffUserId,
        key: command.intentKey,
        gesture: DECLARE_GESTURE,
        subject: intentSubject(command.payload.siren, command.payload),
      },
      CREATED_ID_REPLAY,
      (seal) => this.declare(command, seal),
    );
  }

  private declare(
    command: DeclareLegalEntityCommand,
    seal: (id: string) => Promise<void>,
  ): Promise<string> {
    return this.uow.run(async () => {
      const { id } = await this.entities.declare(command.payload);
      await this.issuers.save(InvoiceIssuerSettings.openFor(id));
      await this.collectionSettings.save(EntityCollectionSettings.openFor(id));
      await seal(id);
      return id;
    });
  }
}

/** Le nom stable du geste, dans le registre des intentions. */
const DECLARE_GESTURE = "accounting.declare-legal-entity";
