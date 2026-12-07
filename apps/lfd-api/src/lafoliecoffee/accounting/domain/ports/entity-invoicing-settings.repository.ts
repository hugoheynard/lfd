import type { EntityInvoicingSettings } from "../entities/entity-invoicing-settings.js";

/** Port d'**écriture** des réglages de la facturation d'une entité (`entity_invoicing_settings`). */
export abstract class EntityInvoicingSettingsRepository {
  /** Les réglages de l'entité ; sans ligne, l'état éteint ({@link EntityInvoicingSettings.absent}). */
  abstract load(legalEntityId: string): Promise<EntityInvoicingSettings>;

  /**
   * Écrit l'agrégat ; la ligne est créée à la première bascule.
   *
   * @throws {AutoInvoicingChangedConcurrentlyError} la ligne a changé (ou est née) depuis la lecture.
   */
  abstract save(settings: EntityInvoicingSettings): Promise<void>;
}
