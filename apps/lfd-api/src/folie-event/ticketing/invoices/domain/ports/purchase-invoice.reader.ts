import type { RefundReason } from "../../../refunds/domain/refund-decision.js";

/** Une décision de remboursement qui n'a pas encore son avoir. */
export interface UncreditedRefund {
  readonly decisionId: string;
  /** La somme de ses lignes, en centimes TTC ; jamais nulle. */
  readonly amountCents: number;
  readonly reason: RefundReason;
}

/**
 * **Ce que la billetterie sait des pièces d'une commande** — le port de
 * lecture, lu dans la transaction du geste, la commande verrouillée. Le mur
 * est dans la requête : la société de la commande.
 */
export abstract class PurchaseInvoiceReader {
  /** La facture de la commande ; `null` : pas encore émise. */
  abstract invoiceOf(purchaseId: string, legalEntityId: string): Promise<string | null>;

  /** Ses décisions de remboursement à montant, sans avoir, dans l'ordre où elles ont été prises. */
  abstract uncreditedRefunds(
    purchaseId: string,
    legalEntityId: string,
  ): Promise<readonly UncreditedRefund[]>;
}
