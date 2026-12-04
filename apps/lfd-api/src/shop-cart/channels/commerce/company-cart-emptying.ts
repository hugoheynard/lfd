/**
 * **« Vide ce panier de société »** — l'écriture que le panier publie pour le
 * commerce, déclarée et implémentée par lui.
 *
 * Le staff « supprime » un panier pro en cours depuis le back-office : le
 * panier n'est pas détruit, il est vidé. Zéro ligne est un état de plein droit
 * (« j'ai tout retiré » se voit sur les autres appareils du client), et un
 * panier vide sort déjà des paniers en cours. Le client retrouve un panier vide.
 */
export abstract class CompanyCartEmptying {
  /**
   * Vide le panier s'il est rattaché à une société. Rend `false` si le panier
   * n'existe pas ou s'il est personnel — le staff n'a pas la main dessus.
   * Vider un panier déjà vide rend `true` et laisse le même état.
   */
  abstract empty(cartId: string): Promise<boolean>;
}
