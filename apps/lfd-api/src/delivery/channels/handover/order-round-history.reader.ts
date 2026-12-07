/**
 * **« Cette commande a-t-elle été sur une tournée partie ? »** — publié par la
 * livraison pour le retrait enregistré après coup
 * (`le-pointage-et-les-rattrapages.md`). Une commande en livraison qu'aucune
 * tournée partie n'a emportée se rattrape comme un retrait — une tournée
 * restée au dépôt n'a rien remis à la porte ; une commande qui a eu un arrêt
 * sur une tournée partie, même clos, se rattrape par cet arrêt, dont le jour
 * fait foi. Même règle que `OrdersOnRoundReader`, par lot, que la liste des
 * bons à constater lit. Déclaré ET implémenté par la livraison.
 */
export abstract class OrderRoundHistoryReader {
  /** Au moins un arrêt de commande, vivant, retiré ou clos, d'une tournée partie, tous jours confondus. */
  abstract everOnRound(orderId: string): Promise<boolean>;
}
