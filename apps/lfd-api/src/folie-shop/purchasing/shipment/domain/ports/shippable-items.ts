import type { PurchaseOrderStatus } from "../../../purchase-order/domain/entities/purchase-order.js";

/**
 * Un article de commande vu d'un conteneur : ce qui en a été commandé, et ce
 * que les AUTRES conteneurs en emportent (annulés et perdus exceptés), les
 * pièces reçues sans avoir été annoncées comprises.
 */
export interface ShippableItem {
  readonly orderItemId: string;
  readonly orderId: string;
  readonly orderReference: string;
  readonly orderStatus: PurchaseOrderStatus;
  readonly supplierId: string;
  readonly sku: string;
  readonly ordered: number;
  readonly shippedElsewhere: number;
}

/** Ce qui reste à mettre en conteneur d'un article, jamais négatif. */
export function remainingOf(item: ShippableItem): number {
  return Math.max(0, item.ordered - item.shippedElsewhere);
}

/**
 * **Ce qu'un fournisseur a encore à expédier** (`plan-stock.md`, § 4.3) :
 * les articles de ses commandes passées, dans l'ordre de passage des
 * commandes, épuisés compris.
 */
export abstract class ShippableItemsReader {
  /** @param exceptShipmentId le conteneur dont on refait le contenu ; `null` : aucun. */
  abstract ofSupplier(
    supplierId: string,
    exceptShipmentId: string | null,
  ): Promise<readonly ShippableItem[]>;
}

/**
 * Les mêmes articles **sous le verrou de leurs commandes**, pour le geste qui
 * les met en conteneur : deux conteneurs qui se disputent le même reste, ou
 * une réduction de la commande, attendent leur tour. À appeler dans l'unité
 * de travail du geste, AVANT de charger le conteneur : toujours dans cet
 * ordre, pour que deux gestes croisés ne s'interbloquent pas.
 */
export abstract class ShippableItemsHold {
  /** Un identifiant inconnu n'a pas d'entrée. */
  abstract hold(
    orderItemIds: readonly string[],
    exceptShipmentId: string,
  ): Promise<ReadonlyMap<string, ShippableItem>>;

  /** Les articles des commandes de ce fournisseur que le conteneur emporte déjà. */
  abstract carriedFrom(supplierId: string, shipmentId: string): Promise<readonly string[]>;
}
