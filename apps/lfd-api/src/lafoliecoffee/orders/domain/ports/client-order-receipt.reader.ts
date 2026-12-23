/**
 * **Ce client peut-il télécharger le reçu de cette commande ?**
 *
 * Déclaré par la commande, implémenté par la comptabilité, qui tient la vente.
 * Le mur est dans la requête : la commande est celle que CE client a passée.
 */
export abstract class ClientOrderReceiptReader {
  /**
   * @returns `null` quand la commande n'est pas celle d'un particulier passée
   *   par ce client : la question ne se pose pas.
   */
  abstract availableTo(orderId: string, userId: string): Promise<boolean | null>;
}
