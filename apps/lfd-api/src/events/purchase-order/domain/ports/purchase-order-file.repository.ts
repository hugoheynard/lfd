import type { PurchaseOrderFile } from "../entities/purchase-order-file.js";

/**
 * Port d'**écriture** des bons. L'appelant tient déjà le verrou de l'événement
 * (`EventRepository.load`) : deux gestes sur ses bons se jugent l'un après l'autre.
 */
export abstract class PurchaseOrderFileRepository {
  /** Les versions d'un couple ; un dossier vide si rien n'est parti. */
  abstract load(orderId: string, supplierId: string): Promise<PurchaseOrderFile>;

  /** Le dossier qui contient ce bon, ou `null` s'il n'est pas de cet événement. */
  abstract loadHolding(eventId: string, purchaseOrderId: string): Promise<PurchaseOrderFile | null>;

  /** Écrit les versions refermées, puis celle qui vient d'être émise. */
  abstract save(file: PurchaseOrderFile): Promise<void>;
}
