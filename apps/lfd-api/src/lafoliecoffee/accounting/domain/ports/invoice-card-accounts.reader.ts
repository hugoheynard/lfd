/** Les comptes qui ont encaissé par carte les commandes d'une facture. */
export abstract class InvoiceCardAccountsReader {
  /**
   * Par facture, ses comptes sans doublon, dans l'ordre de ses commandes puis
   * des paiements. Une facture dont aucun paiement encaissé n'est connu est
   * absente. Une lecture pour tout le lot.
   */
  abstract accountsOf(
    invoiceIds: readonly string[],
  ): Promise<ReadonlyMap<string, readonly string[]>>;
}
