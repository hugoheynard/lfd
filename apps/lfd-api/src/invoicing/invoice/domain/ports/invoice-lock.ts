/**
 * **Le verrou d'une facture** : le `FOR UPDATE` de sa ligne `invoice`, dans
 * la transaction ambiante. L'encaissement par carte et l'émission d'un avoir
 * le prennent EN PREMIER : un avoir et un paiement concurrents ne lisent
 * jamais le même reste dû.
 */
export abstract class InvoiceLock {
  /** Rend `false` quand la facture n'existe pas. */
  abstract lock(invoiceId: string): Promise<boolean>;
}
