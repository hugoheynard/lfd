import { Injectable } from "@nestjs/common";

import type { SubjectRefundOutcome } from "../../../../payment/channels/subjects/index.js";
import { euros } from "../../../documents/domain/services/invoice-pdf-wording.js";
import type { Invoice } from "../../domain/entities/invoice.js";
import type { InvoiceCardSettlement } from "../../domain/entities/invoice-card-settlement.js";
import { InvoiceCardSettlementRepository } from "../../domain/ports/invoice-card-settlement.repository.js";
import { InvoiceCardBell } from "./invoice-card-bell.js";

/** Ce qu'un genre d'issue fait sonner : une référence et une phrase, ou rien. */
interface Ringing {
  readonly reference: string;
  readonly sentence: string;
}

/**
 * **Chaque genre d'issue, et ce qu'il dit à l'équipe** — exhaustif : un genre
 * de plus sans sa réaction ne compile pas. L'argent rendu se constate par un
 * avoir ; l'argent pas rendu se regarde chez le prestataire. Un constat non
 * terminal ou un essai accepté attend la suite.
 */
function ringingOf(number: string, o: SubjectRefundOutcome): Ringing | null {
  const done = (amountCents: number): string =>
    `${euros(amountCents)} ont été remboursés par carte sur la facture ${number}. Elle reste ` +
    "réglée : constatez ce remboursement par un avoir.";
  const failed = (amountCents: number | null): string =>
    `Un remboursement par carte de la facture ${number}` +
    `${amountCents === null ? "" : ` (${euros(amountCents)})`} n'a pas rendu l'argent. ` +
    "Vérifiez-le chez le prestataire, puis relancez-le ou remboursez autrement.";
  switch (o.kind) {
    case "recorded":
    case "issued":
      return null;
    case "succeeded":
      return { reference: o.refundId, sentence: done(o.amountCents) };
    case "settled_elsewhere":
      return { reference: o.refundId, sentence: done(o.amountCents) };
    case "failed":
      return { reference: `${o.refundId}:failed`, sentence: failed(o.amountCents) };
    case "reversed":
      return { reference: `${o.refundId}:reversed`, sentence: failed(o.amountCents) };
    case "rejected":
      return { reference: `rejected:${o.providerRef}`, sentence: failed(o.amountCents) };
    case "attempted":
      return {
        reference: `attempt:${o.requestId ?? o.position.subject.id}:${String(o.generation)}`,
        sentence: failed(null),
      };
  }
}

/**
 * **Un remboursement du paiement d'une facture** (plan
 * `plan-facture-payee-par-lien.md`, § 9.1 B4) : le règlement inscrit le
 * remboursé que `payment` recalcule, et la cloche sonne. La facture n'est
 * pas rendue impayée — un remboursement de facture se fait par avoir
 * (décidé par Hugo le 2026-12-18). Appelé dans la transaction de `payment` :
 * une panne lève, et le constat se rejoue.
 */
@Injectable()
export class InvoiceCardRefundOutcomes {
  constructor(
    private readonly settlements: InvoiceCardSettlementRepository,
    private readonly bell: InvoiceCardBell,
  ) {}

  async apply(
    invoice: Invoice,
    settlement: InvoiceCardSettlement | null,
    outcome: SubjectRefundOutcome,
  ): Promise<void> {
    if (settlement?.noteRefunded(outcome.position.refundedCents) === true) {
      await this.settlements.save(settlement);
    }
    const ringing = ringingOf(invoice.number, outcome);
    if (ringing !== null) {
      await this.bell.refund(invoice, ringing.reference, ringing.sentence);
    }
  }
}
