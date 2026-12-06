/**
 * **Le pointage des restaurants d'un mois** — l'onglet « Restaurants » des
 * rattrapages (voir `commandes-a-zero-et-offertes.md`, § 8).
 */
export class GetInHousePointageQuery {
  constructor(
    /** `AAAA-MM`, mois civil de Paris. */
    readonly month: string,
  ) {}
}
