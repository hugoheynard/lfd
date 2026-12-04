/** Ce virement reçu règle ces factures, une fois pour toutes. */
export interface TransferSettlementRequest {
  readonly invoiceIds: readonly string[];
  /** L'identifiant du virement chez l'appelant, opaque pour le bloc. */
  readonly bankTransferRef: string;
}

/**
 * **Ce qu'une application dit au bloc d'un règlement** — un port à part
 * d'`Invoices`, qui émet : la porte des émissions ne s'élargit pas. Le bloc
 * range le règlement chez lui (`invoice_transfer_settlement`) et répond
 * ensuite seul à « réglée par virement ? »
 * (`le-bloc-invoicing.md`, § 3).
 *
 * S'exécute **dans l'unité de travail de l'appelant** : un échec de
 * l'appelant n'écrit rien.
 */
export abstract class InvoiceSettlements {
  /**
   * Range le règlement de chaque facture par ce virement, à l'instant de
   * l'horloge.
   *
   * @throws {InvoiceSettlementRefusedError} `invoice_already_settled` : une
   *         facture porte déjà un règlement ; rien n'est écrit.
   */
  abstract recordTransfer(request: TransferSettlementRequest): Promise<void>;
}
