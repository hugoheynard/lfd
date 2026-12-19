import { Injectable } from "@nestjs/common";
import { instantToLocal } from "@lfd/contracts";

import {
  StandaloneCreditNoteRefusedError,
  type StandaloneCreditAmount,
} from "../../../../invoicing/channels/requests/index.js";
import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { BusinessError } from "../../../../platform/shared/errors/app-error.js";
import {
  RefundCreditNotes,
  type CreditedDecision,
} from "../../refunds/domain/ports/refund-credit-notes.js";
import { creditNoteReasonOf } from "../domain/credit-note-reasons.js";
import { PurchaseInvoiceLedger } from "../domain/ports/purchase-invoice-ledger.js";
import { PurchaseInvoiceReader } from "../domain/ports/purchase-invoice.reader.js";
import { EventInvoiceRequests } from "./event-invoice-requests.js";

/** L'avoir d'un remboursement est refusé par la facture : rien n'est rendu. */
export class RefundCreditNoteRefusedError extends BusinessError {
  constructor(invoiceRef: string, code: string) {
    super(
      "folie_event.refund.credit_note_refused",
      `L'avoir de ce remboursement est refusé sur la facture ${invoiceRef} (${code}) : rien n'est rendu. Vérifiez les avoirs déjà émis sur cette commande, puis recommencez.`,
    );
  }
}

/**
 * **Les avoirs d'une commande facturée** (`plan-e5.md`, § 12.5) — le côté
 * billetterie de `RefundCreditNotes`, par la porte unique
 * {@link EventInvoiceRequests}. Dans la transaction de l'appelant, la
 * commande verrouillée ; l'ordre des verrous finit par le compteur de
 * numérotation de la société, pris par la facture.
 */
@Injectable()
export class PurchaseCreditNotes extends RefundCreditNotes {
  constructor(
    private readonly requests: EventInvoiceRequests,
    private readonly reader: PurchaseInvoiceReader,
    private readonly ledger: PurchaseInvoiceLedger,
    private readonly ids: IdGenerator,
  ) {
    super();
  }

  /** Sans facture, rien : le billet annulé suffit. Un montant nul n'a pas d'avoir. */
  async creditDecision(decision: CreditedDecision): Promise<void> {
    const invoiceId = await this.reader.invoiceOf(decision.purchaseId, decision.legalEntityId);
    if (invoiceId === null || decision.amount === 0) {
      return;
    }
    const amount: StandaloneCreditAmount =
      decision.amount === "remainder"
        ? { kind: "total" }
        : { kind: "amount", amountCents: decision.amount };
    await this.credit(invoiceId, decision, amount);
  }

  /**
   * Les remboursements décidés AVANT que la facture n'existe : l'émission les
   * crédite aussitôt, dans sa transaction, pour que la facture et ses avoirs
   * disent ce qui a été gardé.
   */
  async creditOutstanding(
    purchaseId: string,
    legalEntityId: string,
    invoiceId: string,
    at: Date,
  ): Promise<void> {
    for (const refund of await this.reader.uncreditedRefunds(purchaseId, legalEntityId)) {
      await this.credit(
        invoiceId,
        { purchaseId, legalEntityId, decisionId: refund.decisionId, reason: refund.reason, at },
        { kind: "amount", amountCents: refund.amountCents },
      );
    }
  }

  private async credit(
    invoiceId: string,
    decision: Omit<CreditedDecision, "amount">,
    amount: StandaloneCreditAmount,
  ): Promise<void> {
    const creditNoteId = this.ids.next();
    try {
      await this.requests.credit({
        id: creditNoteId,
        issuedOn: instantToLocal(decision.at).day,
        correctedInvoiceId: invoiceId,
        amount,
        reason: creditNoteReasonOf(decision.reason),
      });
    } catch (error: unknown) {
      if (error instanceof StandaloneCreditNoteRefusedError) {
        throw new RefundCreditNoteRefusedError(error.invoiceRef, error.refusal);
      }
      throw error;
    }
    await this.ledger.recordCreditNote({
      creditNoteId,
      purchaseId: decision.purchaseId,
      refundDecisionId: decision.decisionId,
      legalEntityId: decision.legalEntityId,
      at: decision.at,
    });
  }
}
