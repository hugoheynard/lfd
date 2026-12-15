/** Ce que les conteneurs emportent d'une commande, annulés et perdus exceptés. */
export interface ShippedOrder {
  /** Les pièces en conteneur, par identifiant d'article de commande ; absent : aucune. */
  readonly pieces: ReadonlyMap<string, number>;
  /** Les références des conteneurs qui en emportent. */
  readonly shipments: readonly string[];
}

/**
 * Ce qui est déjà expédié d'une commande (`plan-stock.md`, § 4.3), lu **sous
 * le verrou de la commande** : mettre en conteneur prend le même, donc rien
 * ne part entre la lecture et l'écriture. À appeler dans l'unité de travail
 * du geste, avant de charger la commande.
 */
export abstract class ShippedOrderPieces {
  /** Une commande inconnue rend un contenu vide. */
  abstract hold(orderId: string): Promise<ShippedOrder>;
}
