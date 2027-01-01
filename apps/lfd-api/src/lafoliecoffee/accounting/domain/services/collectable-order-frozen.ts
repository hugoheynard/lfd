import { TechnicalError } from "../../../../platform/shared/errors/app-error.js";
import type { CollectableOrder } from "../ports/collection-candidates.reader.js";
import type { FrozenInvoiceOrder } from "./invoice-dossier.types.js";

/** Un arrêté calculé sur un bon dont le détail n'a pas été lu. */
export class FrozenOrderMissingError extends TechnicalError {
  constructor(orderNumber: string) {
    super(
      "accounting.collection.frozen_order_missing",
      `Le bon ${orderNumber} est déjà facturé : le lot ne peut pas lui calculer une seconde facture. Rien n'a été enregistré. Prévenir la technique.`,
    );
  }
}

/**
 * Le détail figé d'un bon que le lot arrête lui-même, faute de facture émise.
 *
 * @throws {FrozenOrderMissingError} le bon est facturé : jamais un montant supposé.
 */
export function frozenOf(order: CollectableOrder): FrozenInvoiceOrder {
  if (order.frozen === null) {
    throw new FrozenOrderMissingError(order.orderNumber);
  }
  return order.frozen;
}
