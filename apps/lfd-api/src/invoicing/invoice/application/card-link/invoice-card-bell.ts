import { Injectable } from "@nestjs/common";

import { Clock } from "../../../../platform/time/clock.js";
import { StaffNotifier } from "../../../../staff/notifications/domain/ports/staff-notifier.js";
import { euros } from "../../../documents/domain/services/invoice-pdf-wording.js";
import type { Invoice } from "../../domain/entities/invoice.js";

/** La fiche d'une facture au back-office. */
export function invoiceScreenOf(invoiceId: string): string {
  return `/finance/factures/${invoiceId}`;
}

/**
 * **La cloche d'une facture payée par carte** — ce que l'équipe doit
 * regarder : un écart entre l'encaissé et le reste dû, un remboursement du
 * paiement. Chaque clé suit le paiement ou le remboursement : un webhook
 * rejoué ne sonne pas deux fois.
 */
@Injectable()
export class InvoiceCardBell {
  constructor(
    private readonly notifier: StaffNotifier,
    private readonly clock: Clock,
  ) {}

  /** Encaissé au-delà du reste dû : un avoir posé avant le paiement, ou un second paiement. */
  async overpaid(invoice: Invoice, paymentId: string, excessCents: number): Promise<void> {
    await this.ring(invoice, {
      kind: "invoice.card_overpaid",
      key: paymentId,
      subject: `Facture ${invoice.number} : trop-perçu par carte`,
      body:
        `Le paiement par carte de la facture ${invoice.number} dépasse son reste dû de ` +
        `${euros(excessCents)}. Remboursez ce montant au client depuis le paiement carte, ` +
        "puis vérifiez la facture.",
    });
  }

  /** Encaissé en deçà du reste dû : la facture reste à payer pour la différence. */
  async underpaid(invoice: Invoice, paymentId: string, shortCents: number): Promise<void> {
    await this.ring(invoice, {
      kind: "invoice.card_underpaid",
      key: paymentId,
      subject: `Facture ${invoice.number} : réglée en partie par carte`,
      body:
        `Le paiement par carte de la facture ${invoice.number} laisse ${euros(shortCents)} ` +
        "à régler. Demandez le reste au client, ou constatez-le par un avoir.",
    });
  }

  /** Un remboursement du paiement : rendu, ou pas rendu. Le règlement n'est pas défait. */
  async refund(invoice: Invoice, reference: string, sentence: string): Promise<void> {
    await this.ring(invoice, {
      kind: "invoice.card_refund",
      key: reference,
      subject: `Facture ${invoice.number} : remboursement par carte`,
      body: sentence,
    });
  }

  private async ring(
    invoice: Invoice,
    notice: {
      readonly kind: string;
      readonly key: string;
      readonly subject: string;
      readonly body: string;
    },
  ): Promise<void> {
    await this.notifier.notify([
      {
        kind: notice.kind,
        subject: notice.subject,
        body: notice.body,
        link: invoiceScreenOf(invoice.id),
        idempotencyKey: `notification:${notice.kind}:${invoice.id}:${notice.key}`,
        occurredAt: this.clock.now(),
      },
    ]);
  }
}
