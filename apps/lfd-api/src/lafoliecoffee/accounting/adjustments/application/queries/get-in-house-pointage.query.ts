/**
 * **Le pointage des restaurants d'un mois** — l'onglet « Restaurants » des
 * rattrapages (plan `plan-commandes-a-zero-et-offertes.md`, § 2.7).
 */
export class GetInHousePointageQuery {
  constructor(
    /** `AAAA-MM`, mois civil de Paris. */
    readonly month: string,
  ) {}
}
