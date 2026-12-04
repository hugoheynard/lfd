/**
 * Query **staff** : les commandes d'un jour de service, `AAAA-MM-JJ`, par point
 * de retrait / livraison et par clientèle — l'onglet J+1 de la Synthèse du jour.
 */
export class GetDayOrderMixQuery {
  constructor(readonly day: string) {}
}
