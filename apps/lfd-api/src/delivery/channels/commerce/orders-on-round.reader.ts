/**
 * **« Lesquelles de ces commandes ont été sur une tournée partie ? »** —
 * publié par la livraison pour les bons à constater du commerce
 * (`le-pointage-et-les-rattrapages.md`) : une livraison qu'aucune tournée
 * partie n'a emportée s'enregistre après coup depuis sa ligne ; les autres
 * passent par l'arrêt de leur tournée. La règle de `OrderRoundHistoryReader`,
 * que le retrait juge au geste : la ligne et le geste disent la même chose.
 * Déclaré ET implémenté par la livraison, par lot.
 */
export abstract class OrdersOnRoundReader {
  /** Les commandes qui ont au moins un arrêt de commande, quel qu'il soit, sur une tournée partie. */
  abstract everOnRound(orderIds: readonly string[]): Promise<ReadonlySet<string>>;
}
