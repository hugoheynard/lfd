import type { EntityCollectionSettings } from "../entities/entity-collection-settings.js";

/**
 * Port d'**écriture** des réglages du prélèvement d'une entité
 * (`entity_collection_settings` et ses plafonds de banque).
 */
export abstract class EntityCollectionSettingsRepository {
  /** Les réglages de l'entité, ou `null` si sa ligne manque. */
  abstract load(legalEntityId: string): Promise<EntityCollectionSettings | null>;

  /**
   * Écrit l'agrégat entier, plafonds compris ; une ligne absente est créée.
   *
   * @throws {LegalEntityChangedConcurrentlyError} la ligne a changé depuis la lecture.
   */
  abstract save(settings: EntityCollectionSettings): Promise<void>;
}
