import type { RefundReason } from "../refund-decision.js";

/** La décision qu'un avoir corrigerait, telle qu'elle vient d'être écrite. */
export interface CreditedDecision {
  readonly purchaseId: string;
  readonly legalEntityId: string;
  readonly decisionId: string;
  /** Le montant TTC rendu ; `"remainder"` : tout l'encaissé (une commande sans billets). */
  readonly amount: number | "remainder";
  readonly reason: RefundReason;
  readonly at: Date;
}

/**
 * **L'avoir d'un remboursement** (`plan-e5.md`, § 12.5) — dans la
 * transaction du remboursement, après la demande à `payment` : une commande
 * facturée reçoit l'avoir du montant de la décision ; sans facture, pas
 * d'avoir (le billet annulé suffit). Un refus de l'avoir défait tout le
 * remboursement : rien n'est rendu, l'équipe voit le refus et réessaie.
 */
export abstract class RefundCreditNotes {
  /** @throws un refus de l'avoir, nommé — la transaction est défaite. */
  abstract creditDecision(decision: CreditedDecision): Promise<void>;
}
