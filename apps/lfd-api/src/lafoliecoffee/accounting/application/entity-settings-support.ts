import type { EntityCollectionSettings } from "../domain/entities/entity-collection-settings.js";
import type { InvoiceIssuerSettings } from "../domain/entities/invoice-issuer-settings.js";
import {
  EntityCollectionSettingsMissingError,
  InvoiceIssuerMissingError,
} from "../domain/errors/entity-settings-errors.js";
import type { EntityCollectionSettingsRepository } from "../domain/ports/entity-collection-settings.repository.js";
import type { InvoiceIssuerSettingsRepository } from "../domain/ports/invoice-issuer-settings.repository.js";

/**
 * La facturation d'une entité dont l'existence est déjà établie, ou un refus
 * **nommé** : une entité sans sa ligne n'a ni préfixe ni mentions à inventer.
 */
export async function loadIssuerOrFail(
  issuers: InvoiceIssuerSettingsRepository,
  legalEntityId: string,
): Promise<InvoiceIssuerSettings> {
  const issuer = await issuers.load(legalEntityId);
  if (issuer === null) {
    throw new InvoiceIssuerMissingError(legalEntityId);
  }
  return issuer;
}

/** Les réglages du prélèvement d'une entité établie, ou un refus nommé. */
export async function loadCollectionSettingsOrFail(
  settings: EntityCollectionSettingsRepository,
  legalEntityId: string,
): Promise<EntityCollectionSettings> {
  const found = await settings.load(legalEntityId);
  if (found === null) {
    throw new EntityCollectionSettingsMissingError(legalEntityId);
  }
  return found;
}
