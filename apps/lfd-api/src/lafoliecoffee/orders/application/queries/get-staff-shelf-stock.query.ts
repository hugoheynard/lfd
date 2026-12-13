/**
 * Query : le reste du jour à une vitrine, pour la saisie de l'équipe (plan
 * `documentation/commandes/passation/plan-livraison-du-jour-sur-stock.md`, § 7).
 */
export class GetStaffShelfStockQuery {
  constructor(readonly siteId: string) {}
}
