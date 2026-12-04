import { CommandHandler, type ICommandHandler } from "@nestjs/cqrs";

import { UnitOfWork } from "../../../../platform/database/unit-of-work.js";
import { IssuedDraftMandates } from "../../domain/ports/issued-draft-mandates.js";
import { EntityCollectionSettingsRepository } from "../../domain/ports/entity-collection-settings.repository.js";
import { PrintableIdentity } from "../../../../legal-entities/channels/readings/printable-identity.js";
import { defaultsChangeReprintsDraft } from "../../domain/services/mandate-printed-zones.js";
import { MandateDefaults } from "../../domain/value-objects/mandate-defaults.js";
import { loadCollectionSettingsOrFail } from "../entity-settings-support.js";
import { identityOrFail } from "../legal-entity-support.js";
import { SetMandateDefaultsCommand } from "./legal-entity-commands.js";

/**
 * Règle ce que les mandats de cette entité diront du contrat.
 *
 * ## Pas d'événement de journal, contrairement au délai de pré-notification
 *
 * Le délai est **opposable au débiteur** : il annonce combien de jours avant le
 * débit il sera prévenu, et le changer change une promesse. Ces deux réglages,
 * eux, sont indicatifs — la norme le dit de la zone 20, et la zone 12 se relit
 * sur chaque mandat déjà signé, qui garde la sienne. Journaliser ce qui
 * n'engage personne dilue un journal qu'on lit pour répondre à « qui a changé
 * quoi » le jour d'une contestation.
 *
 * ⚠️ À rouvrir si la zone 12 devenait modifiable après le premier mandat sans
 * qu'on s'en aperçoive : passer de récurrent à ponctuel change ce qu'un mandat
 * futur autorise, et ça, ça s'explique.
 *
 * ## Les brouillons deviennent caducs quand leur papier change (2026-09-15)
 *
 * Plan `documentation/comptabilite/mandat/mandat-deux-schemas.md` : le type de
 * paiement s'imprime sous les deux schémas, la description sous CORE seulement.
 * Chaque brouillon révoqué a SON fait `payment_mandate.draft_voided`, dans la
 * transaction du réglage — la trace du geste est donc là où elle compte, sur le
 * papier qui ne vaut plus rien.
 */
@CommandHandler(SetMandateDefaultsCommand)
export class SetMandateDefaultsHandler implements ICommandHandler<SetMandateDefaultsCommand, void> {
  constructor(
    private readonly entities: PrintableIdentity,
    private readonly collectionSettings: EntityCollectionSettingsRepository,
    private readonly drafts: IssuedDraftMandates,
    private readonly uow: UnitOfWork,
  ) {}

  async execute({ legalEntityId, payload }: SetMandateDefaultsCommand): Promise<void> {
    // L'entité d'abord : une entité inconnue est un 404, pas des réglages absents.
    await identityOrFail(this.entities, legalEntityId);
    const settings = await loadCollectionSettingsOrFail(this.collectionSettings, legalEntityId);
    const previous = settings.mandateDefaults;
    const next = MandateDefaults.create(payload.contractDescription, payload.paymentType);
    settings.setMandateDefaults(next);

    if (!defaultsChangeReprintsDraft(previous, next, settings.mandateScheme)) {
      await this.collectionSettings.save(settings);
      return;
    }
    const voided = await this.uow.run(async () => {
      await this.collectionSettings.save(settings);
      return this.drafts.voidDraftsOf(legalEntityId, "mandate_defaults_changed", "staff");
    });
    await this.drafts.announceVoided(voided, "mandate_defaults_changed");
  }
}
