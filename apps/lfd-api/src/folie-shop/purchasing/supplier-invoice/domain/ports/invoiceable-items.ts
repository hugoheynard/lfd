import type { InvoiceableItem } from "../entities/invoice-line.js";

/** Des articles de commande, par lot, pour lire ou saisir une facture. */
export abstract class InvoiceableItemsReader {
  /** Un identifiant inconnu n'a pas d'entrée. */
  abstract itemsOf(orderItemIds: readonly string[]): Promise<ReadonlyMap<string, InvoiceableItem>>;
}

/**
 * Tous les articles des commandes qu'une facture vise, les siens compris : de
 * quoi signaler ce qu'elles ont reçu et qu'elle ne facture pas.
 */
export abstract class OrderedItemsReader {
  abstract itemsOfOrders(
    orderIds: readonly string[],
  ): Promise<ReadonlyMap<string, InvoiceableItem>>;
}

/**
 * Les mêmes articles **sous le verrou de leurs commandes**, dans l'ordre de
 * leurs identifiants, comme tout geste des achats : une réception, une clôture
 * ou une autre facture sur les mêmes commandes attendent leur tour. À appeler
 * après la facture et AVANT la valeur du stock.
 */
export abstract class InvoiceableItemsHold {
  abstract hold(orderItemIds: readonly string[]): Promise<ReadonlyMap<string, InvoiceableItem>>;
}
