/**
 * **« Cette commande a-t-elle déjà été sur une tournée ? »** — publié par la
 * livraison pour le retrait enregistré après coup
 * (`le-pointage-et-les-rattrapages.md`). Une commande en livraison qui n'a
 * jamais eu d'arrêt (aucune tournée faite) se rattrape comme un retrait ;
 * une commande qui en a eu un, même retiré, se rattrape par l'arrêt de sa
 * tournée, dont le jour fait foi. Déclaré ET implémenté par la livraison.
 */
export abstract class OrderRoundHistoryReader {
  /** Au moins un arrêt de commande, vivant, retiré ou clos, tous jours confondus. */
  abstract everOnRound(orderId: string): Promise<boolean>;
}
