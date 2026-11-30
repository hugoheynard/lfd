/**
 * **« Lesquelles de ces commandes ont déjà été sur une tournée ? »** — publié
 * par la livraison pour les bons à constater du commerce
 * (`le-pointage-et-les-rattrapages.md`) : une livraison qui n'a jamais eu
 * d'arrêt s'enregistre après coup depuis sa ligne ; les autres passent par
 * l'arrêt de leur tournée. Déclaré ET implémenté par la livraison, par lot.
 */
export abstract class OrdersOnRoundReader {
  /** Les commandes qui ont au moins un arrêt de commande, quel qu'il soit. */
  abstract everOnRound(orderIds: readonly string[]): Promise<ReadonlySet<string>>;
}
