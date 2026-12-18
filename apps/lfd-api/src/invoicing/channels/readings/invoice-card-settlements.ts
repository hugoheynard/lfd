/** Une facture réglée par un paiement par carte, telle que le registre la garde. */
export interface InvoiceCardSettlementRecord {
  readonly invoiceId: string;
  /** L'identifiant du paiement chez `payment`, opaque pour le bloc. */
  readonly cardPaymentId: string;
  /** Le montant réellement encaissé, en centimes. */
  readonly amountCents: number;
  /** Le remboursé connu de ce paiement, en centimes. */
  readonly refundedCents: number;
  readonly settledAt: Date;
}

/**
 * **Ce que le bloc sait des règlements par carte** — la seule lecture de
 * « réglée par carte » d'une facture à payer par son lien. Une facture 48
 * sans déjà payé est IMPAYÉE tant qu'elle n'est pas ici, à l'inverse du
 * virement, tenu pour reçu (`plan-facture-payee-par-lien.md`, § 9.2 S7). Par
 * lot : la page de l'appelant, jamais l'historique entier.
 */
export abstract class InvoiceCardSettlements {
  /** Le règlement de chaque facture demandée ; une facture non réglée est absente. */
  abstract of(
    invoiceIds: readonly string[],
  ): Promise<ReadonlyMap<string, InvoiceCardSettlementRecord>>;
}
