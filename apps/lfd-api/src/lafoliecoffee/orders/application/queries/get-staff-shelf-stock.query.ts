/**
 * Query : le reste du jour à une vitrine, pour la saisie de l'équipe (plan
 * `documentation/limites-de-commande/jour-meme-sur-stock.md`).
 */
export class GetStaffShelfStockQuery {
  constructor(readonly siteId: string) {}
}
