/**
 * **Le taux de commandes sans rattrapage** d'une période `[from, to[` de
 * jours de Paris (`AAAA-MM-JJ`), avec son détail et la courbe des douze
 * dernières semaines (`plan-pointage-avant-facture.md`, § 23).
 */
export class GetFlowRateQuery {
  constructor(
    readonly from: string,
    readonly to: string,
  ) {}
}
