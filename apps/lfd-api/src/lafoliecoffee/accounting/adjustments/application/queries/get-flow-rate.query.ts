/**
 * **Le taux de commandes sans rattrapage** d'une période `[from, to[` de
 * jours de Paris (`AAAA-MM-JJ`), avec son détail et la courbe des douze
 * dernières semaines (`le-pointage-et-les-rattrapages.md`).
 */
export class GetFlowRateQuery {
  constructor(
    readonly from: string,
    readonly to: string,
  ) {}
}
