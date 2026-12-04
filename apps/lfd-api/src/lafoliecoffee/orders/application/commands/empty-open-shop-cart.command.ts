/** Le staff vide un panier pro en cours (« Supprimer », onglet « Paniers en cours »). */
export class EmptyOpenShopCartCommand {
  constructor(readonly cartId: string) {}
}
