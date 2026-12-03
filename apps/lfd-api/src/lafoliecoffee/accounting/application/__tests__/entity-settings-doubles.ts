import { EntityCollectionSettings } from "../../domain/entities/entity-collection-settings.js";
import { InvoiceIssuerSettings } from "../../../../invoicing/issuer/domain/entities/invoice-issuer-settings.js";
import type { EntityRecord } from "../../../../legal-entities/channels/readings/entity-records.js";
import { EntityCollectionSettingsRepository } from "../../domain/ports/entity-collection-settings.repository.js";
import { InvoiceIssuerSettingsRepository } from "../../../../invoicing/issuer/domain/ports/invoice-issuer-settings.repository.js";
import type { LegalEntityRecord } from "../../domain/ports/legal-entity.reader.js";
import { toLegalEntityRecord } from "../../infrastructure/legal-entity-record.js";

/**
 * Doublés des deux agrégats de l'application autour d'une entité — sa
 * facturation et les réglages de son prélèvement. Chacun hérite du port
 * abstrait ; `log`, s'il est fourni, reçoit chaque écriture.
 */
export class InMemoryInvoiceIssuerSettings extends InvoiceIssuerSettingsRepository {
  readonly rows = new Map<string, InvoiceIssuerSettings>();

  constructor(private readonly log?: string[]) {
    super();
  }

  load(legalEntityId: string): Promise<InvoiceIssuerSettings | null> {
    return Promise.resolve(this.rows.get(legalEntityId) ?? null);
  }

  save(issuer: InvoiceIssuerSettings): Promise<void> {
    this.log?.push("issuer:save");
    this.rows.set(issuer.legalEntityId, issuer);
    return Promise.resolve();
  }

  prefixHolder(prefix: string, exceptLegalEntityId: string): Promise<string | null> {
    const holder = [...this.rows.values()].find(
      (row) => row.legalEntityId !== exceptLegalEntityId && row.invoicePrefix?.value === prefix,
    );
    return Promise.resolve(holder?.legalEntityId ?? null);
  }
}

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

/** Les deux dépôts, garnis des réglages d'une entité qu'on vient de déclarer. */
export function openedSettingsFor(
  legalEntityId: string,
  log?: string[],
): {
  readonly issuers: InMemoryInvoiceIssuerSettings;
  readonly settings: InMemoryEntityCollectionSettings;
} {
  const issuers = new InMemoryInvoiceIssuerSettings(log);
  const settings = new InMemoryEntityCollectionSettings(log);
  issuers.rows.set(legalEntityId, InvoiceIssuerSettings.openFor(legalEntityId));
  settings.rows.set(legalEntityId, EntityCollectionSettings.openFor(legalEntityId));
  return { issuers, settings };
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
