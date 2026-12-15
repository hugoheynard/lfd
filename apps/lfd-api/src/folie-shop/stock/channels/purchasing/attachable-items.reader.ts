import type { OrderItemReference } from "./order-item-reference.js";

/** Un article d'une commande passée, et ce qu'il en reste à expédier. */
export type AttachableItem = OrderItemReference & { readonly remaining: number };

/**
 * **À quelle commande rattacher une pièce que le conteneur n'annonçait pas ?**
 * (`plan-stock.md`, § 5.6) Les articles de ce SKU dans les commandes passées
 * des fournisseurs du conteneur, dans leur ordre de passage, épuisés compris.
 * Déclaré par le stock, implémenté par les achats.
 */
export abstract class AttachableItemsReader {
  abstract attachableOf(shipmentId: string, sku: string): Promise<readonly AttachableItem[]>;
}
