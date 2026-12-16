/** Une semaine ISO d'un article à un point de vente. */
export interface WeekOfSales {
  /** Son lundi, un jour de Paris. */
  readonly monday: string;
  readonly sold: number;
  /**
   * Le physique y est passé à zéro, ou l'article n'y était pas encore : ce qui
   * s'est vendu ne dit pas ce qui se serait vendu.
   */
  readonly stockedOut: boolean;
}

/** Les semaines d'un article à un point de vente en service, toutes celles demandées. */
export interface LocationSales {
  readonly sku: string;
  readonly locationId: string;
  readonly locationName: string;
  readonly locationKind: "shop" | "online";
  /** De la plus ancienne à la plus récente. */
  readonly weeks: readonly WeekOfSales[];
}

/**
 * **Les ventes semaine par semaine, et les ruptures** (`plan-stock.md`,
 * § 10.3), par lot de SKU. Une vente de boutique compte le jour où elle a eu
 * lieu, pas celui où on l'a saisie. Une requête ; aucune valeur.
 */
export abstract class WeeklySalesReader {
  /**
   * Par SKU, puis par emplacement ; un article qui n'a jamais été à un point de
   * vente n'y a pas d'entrée.
   *
   * @param mondays la première et la dernière semaine, par leur lundi.
   */
  abstract weeksOf(
    skus: readonly string[],
    mondays: { readonly first: string; readonly last: string },
  ): Promise<readonly LocationSales[]>;
}
