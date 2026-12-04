/** Une facture réglée par un virement reçu, telle que le registre la garde. */
export interface InvoiceTransferSettlement {
  readonly invoiceId: string;
  /** L'identifiant du virement chez l'appelant, opaque pour le bloc. */
  readonly bankTransferRef: string;
  readonly settledAt: Date;
}

/**
 * **Ce que le bloc sait des règlements par virement** — la seule lecture de
 * « réglée par virement ». Par lot : la page de l'appelant, ou la fenêtre
 * d'un contrôle, jamais l'historique entier.
 */
export abstract class InvoiceTransferSettlements {
  /** Le règlement de chaque facture demandée ; une facture non réglée est absente. */
  abstract of(
    invoiceIds: readonly string[],
  ): Promise<ReadonlyMap<string, InvoiceTransferSettlement>>;

  /** Les règlements rangés à partir de `since` (inclus), par instant puis facture. */
  abstract since(since: Date): Promise<readonly InvoiceTransferSettlement[]>;
}
