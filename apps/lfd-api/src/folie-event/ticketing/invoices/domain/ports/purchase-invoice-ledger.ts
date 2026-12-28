/** Une facture émise pour une commande. */
export interface IssuedPurchaseInvoice {
  readonly purchaseId: string;
  readonly legalEntityId: string;
  readonly eventId: string;
  readonly invoiceId: string;
  readonly at: Date;
}

/** Une émission refusée, ses refus en phrases. */
export interface RefusedPurchaseInvoice {
  readonly purchaseId: string;
  readonly legalEntityId: string;
  readonly eventId: string;
  readonly reasons: readonly string[];
  readonly at: Date;
}

/** L'avoir d'une décision de remboursement. */
export interface IssuedPurchaseCreditNote {
  readonly creditNoteId: string;
  readonly purchaseId: string;
  readonly refundDecisionId: string;
  readonly legalEntityId: string;
  readonly at: Date;
}

/**
 * **Le registre des pièces d'une commande** (`plan-e5.md`, § 12.5) — le port
 * d'écriture. Des écritures nues, et c'est voulu : `invoicing` tient les
 * pièces et leurs invariants (numéro, plafond de l'avoir) ; la billetterie
 * ne fait que noter laquelle va avec quelle commande, une fois — l'unicité
 * est en base (une facture par commande, un avoir par décision), dans la
 * transaction qui a pris le numéro.
 */
export abstract class PurchaseInvoiceLedger {
  /** Note la facture, et résout la commande dans « Factures à reprendre » si elle y était. */
  abstract recordIssued(issued: IssuedPurchaseInvoice): Promise<void>;

  /** Entre la commande dans « Factures à reprendre », ou y compte un essai de plus. */
  abstract recordRefused(refused: RefusedPurchaseInvoice): Promise<void>;

  abstract recordCreditNote(issued: IssuedPurchaseCreditNote): Promise<void>;
}
