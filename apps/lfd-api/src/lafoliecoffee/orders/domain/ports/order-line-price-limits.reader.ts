/**
 * La limite de prix d'un article, telle que la vente l'a figée sur sa ligne :
 * connue — avec sa valeur, ou `null` quand aucune limite n'existait —, ou
 * inconnue : la ligne ne garde aucune trace de son prix. « Inconnue » n'est pas
 * « aucune » : un geste commercial s'y refuse, il ne devine pas.
 */
export type OrderLinePriceLimit =
  | { readonly kind: "known"; readonly lowestUnitMillicents: number | null }
  | { readonly kind: "unknown" };

/**
 * Port de **lecture** des limites de prix figées d'une commande, par article —
 * celles qui valaient à la vente, preuves de volume comprises. Rien n'est
 * retarifé : un geste commercial sur un bon remis se juge contre elles.
 */
export abstract class OrderLinePriceLimitsReader {
  /** Un article de la commande y est toujours ; un article absent n'est pas sur la commande. */
  abstract limitsOf(orderId: string): Promise<ReadonlyMap<string, OrderLinePriceLimit>>;
}
