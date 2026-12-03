import type { EntityCollectionSettings } from "../domain/entities/entity-collection-settings.js";
import { EntityCollectionSettingsMissingError } from "../domain/errors/entity-settings-errors.js";
import type { EntityCollectionSettingsRepository } from "../domain/ports/entity-collection-settings.repository.js";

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
