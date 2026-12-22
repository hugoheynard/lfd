/**
 * **Les commandes qui partent en vrac** — ce que la livraison DÉCLARE et que le
 * commerce implémente (`lafoliecoffee/orders/infrastructure/`), relié dans
 * `appBootstrap/wiring/delivery/delivery-feed.module.ts`.
 *
 * Une commande prise sur la vitrine (`supply = shelf`) ne passe ni au fournil
 * ni au colisage : elle n'a jamais de bac, et le livreur la met dans le camion
 * telle quelle. « Partir » et l'écran de chargement tiennent donc son arrêt
 * pour chargé tant qu'aucun bac ne lui est déclaré
 * (`documentation/limites-de-commande/jour-meme-sur-stock.md`,
 * § 4.3). D'où elle vient se décide au commerce : la livraison lit une
 * réponse, jamais la colonne. Un port à lui (ISP).
 */
export abstract class LooseLoadOrdersReader {
  /**
   * Parmi ces commandes, celles qui partent en vrac : prises sur la vitrine,
   * sans bac. Une commande inconnue du commerce n'y est pas. Une seule lecture,
   * quel que soit le nombre d'identifiants.
   */
  abstract looseAmong(orderIds: readonly string[]): Promise<ReadonlySet<string>>;
}
