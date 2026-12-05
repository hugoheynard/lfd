/**
 * **Le montant facturable des bons**, relu dans la transaction de l'appelant
 * (plan `plan-commandes-a-zero-et-offertes.md`, § 2.1) : le critère unique de
 * « zéro » — `billable_total_cents` une fois le bon soldé, `total_cents`
 * avant. Un bon à total positif mais à facturable nul (tout retourné, rien
 * remis) est un bon à zéro.
 *
 * Port de lecture étroit (ISP) : l'écrivain des lignes `nothing_due` à
 * l'émission n'a besoin que de lui.
 */
export abstract class OrderBillableAmountsReader {
  /** Les bons absents de la base ne figurent pas dans la réponse. */
  abstract amountsOf(orderIds: readonly string[]): Promise<ReadonlyMap<string, number>>;
}
