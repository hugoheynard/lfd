/**
 * **Les faits durables du stock** (`plan-stock.md`, § 7, § 11) : écrits dans la
 * boîte d'envoi dans la transaction de leur geste, pour qui vend en ligne. Leur
 * nom est celui du fait au journal : une valeur écrite. Aucun ne porte de
 * montant ni de donnée de client : une ligne de commande y est sa référence.
 *
 * 🔴 **Aucun abonné à ce jour** (vérifié le 2026-12-16) : la boutique s'y
 * branchera par `@DurableHandler`. Un fait que personne n'écoute reste écrit,
 * sans livraison, et ne retient rien.
 */
export const STOCK_DURABLE_FACTS = {
  /** Un retour client est contrôlé : ce qui est rentré, et ce qui manquait au colis. */
  returned: "folie_shop_stock.returned",
  /** Une ligne réservée part d'une autre source : sa boutique n'a plus la pièce. */
  orderLineRerouted: "folie_shop_stock.order_line_rerouted",
  /** Une ligne a perdu sa réservation, et aucune source ne peut la servir. */
  orderLineUnserved: "folie_shop_stock.order_line_unserved",
  /** Une réception a servi des précommandes ; `waiting` : celles qui attendent encore. */
  preordersServed: "folie_shop_stock_preorder.served",
} as const;
