/**
 * **Les offres encore disponibles pour cet acheteur.** La clientèle se déduit
 * de la société, au serveur : `null` = un particulier ou un visiteur.
 */
export class ListShopGiftsQuery {
  constructor(readonly companyId: string | null) {}
}
