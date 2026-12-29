import type { SupplyOrderFile } from "../entities/supply-order-file.js";

/**
 * Port d'**écriture** des liens. L'appelant tient déjà le verrou de l'événement
 * (`EventRepository.load`).
 */
export abstract class SupplyOrderFileRepository {
  abstract load(eventOrderId: string, supplierId: string): Promise<SupplyOrderFile>;

  /**
   * Referme le lien remplacé, puis écrit le neuf.
   *
   * @throws {SupplyAlreadyOrderedError} un geste simultané a pris la place.
   */
  abstract save(file: SupplyOrderFile): Promise<void>;
}
