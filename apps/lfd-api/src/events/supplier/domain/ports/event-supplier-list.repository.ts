import type { EventSupplierList } from "../entities/event-supplier-list.js";

/** La liste des fournisseurs, en écriture : elle se charge et s'enregistre d'un bloc. */
export abstract class EventSupplierListRepository {
  /** Tous, archivés compris : l'unicité du nom se juge sur eux tous. */
  abstract load(): Promise<EventSupplierList>;

  /**
   * Écrit les fournisseurs que le geste a touchés, sans jamais effacer.
   *
   * @throws {EventSupplierNameTakenError} un geste simultané a pris le même nom.
   * @throws {EventWorkshopTakenError} un geste simultané a posé un atelier.
   */
  abstract save(list: EventSupplierList): Promise<void>;
}
