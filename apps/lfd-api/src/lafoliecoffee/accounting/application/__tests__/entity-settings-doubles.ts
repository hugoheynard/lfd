import { EntityCollectionSettings } from "../../domain/entities/entity-collection-settings.js";
import { InvoiceIssuerSettings } from "../../../../invoicing/channels/__tests__/invoicing-fixtures.js";
import type { EntityRecord } from "../../../../legal-entities/channels/readings/entity-records.js";
import { EntityCollectionSettingsRepository } from "../../domain/ports/entity-collection-settings.repository.js";
import type { LegalEntityRecord } from "../../domain/ports/legal-entity.reader.js";
import { toLegalEntityRecord } from "../../infrastructure/legal-entity-record.js";

/**
 * Doublés autour d'une entité — les réglages de son prélèvement, et sa
 * fiche d'écran. Chacun hérite du port
 * abstrait ; `log`, s'il est fourni, reçoit chaque écriture.
 */
export class InMemoryEntityCollectionSettings extends EntityCollectionSettingsRepository {
  readonly rows = new Map<string, EntityCollectionSettings>();

  constructor(private readonly log?: string[]) {
    super();
  }

  load(legalEntityId: string): Promise<EntityCollectionSettings | null> {
    return Promise.resolve(this.rows.get(legalEntityId) ?? null);
  }

  save(settings: EntityCollectionSettings): Promise<void> {
    this.log?.push("settings:save");
    this.rows.set(settings.legalEntityId, settings);
    return Promise.resolve();
  }
}

/** Les réglages du prélèvement d'une entité qu'on vient de déclarer. */
export function openedSettingsFor(
  legalEntityId: string,
  log?: string[],
): { readonly settings: InMemoryEntityCollectionSettings } {
  const settings = new InMemoryEntityCollectionSettings(log);
  settings.rows.set(legalEntityId, EntityCollectionSettings.openFor(legalEntityId));
  return { settings };
}

/**
 * La fiche d'écran d'une entité, par la vraie composition — sa facturation et
 * son prélèvement à leurs défauts de déclaration, sauf s'ils sont fournis.
 */
export function entityView(
  entity: EntityRecord,
  options: {
    readonly issuer?: InvoiceIssuerSettings;
    readonly settings?: EntityCollectionSettings;
    readonly isLastActive?: boolean;
  } = {},
): LegalEntityRecord {
  return toLegalEntityRecord(
    { ...entity, isLastActive: options.isLastActive ?? entity.isLastActive },
    options.issuer ?? InvoiceIssuerSettings.openFor(entity.id),
    options.settings ?? EntityCollectionSettings.openFor(entity.id),
  );
}
