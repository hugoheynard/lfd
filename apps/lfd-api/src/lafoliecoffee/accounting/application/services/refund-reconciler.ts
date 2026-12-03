import { instantToLocal } from "@lfd/contracts";
import { Injectable } from "@nestjs/common";

import { DomainEventPublisher } from "../../../../platform/events/domain-event-publisher.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { Clock } from "../../../../platform/time/clock.js";
import type { Invoice } from "../../../../invoicing/invoice/domain/entities/invoice.js";
import { RefundNotCreditedEvent } from "../../domain/events/refund-not-credited.event.js";
import { OrderInvoicesReader } from "../../domain/ports/order-invoices.reader.js";
import {
  RefundCreditLinks,
  RefundsToCreditReader,
  type CreditableRefund,
} from "../../domain/ports/refunds-to-credit.js";
import { InvoiceOrderIdsReader } from "../../domain/ports/invoice-order-links.js";
import type { CitedOrder } from "../../domain/services/guarded-order-references.js";
import { OrderInvoiceRequests, type RefundNotCreditedReason } from "./order-invoice-requests.js";

/**
 * **Le rapprochement des remboursements** (plan
 * `facture-carte-et-remboursements.md`) : un
 * BALAYAGE, pas un effet de bord. Pour chaque remboursement réussi sans avoir
 * d'une commande qui a une facture carte, un avoir du montant — ventilé au
 * prorata (`refundCreditNote`), le dernier prenant le reste exact —, demandé
 * par la porte des demandes (`OrderInvoiceRequests`), qui rend le signal
 * quand l'avoir est refusé.
 *
 * Appelé après chaque facture carte émise et après chaque remboursement
 * réussi constaté, **sous le verrou de la commande** que l'appelant a pris :
 * il rattrape donc aussi un remboursement noté avant le retrait.
 *
 * Un remboursement d'**ajustement** (plan M2, §6.1, lot P1.c — la baisse, S1)
 * n'appelle pas d'avoir : la facture est faite sur le montant baissé. Il est
 * rapproché quand même (`refund_credit`, `reason = adjustment`), pour ne plus
 * être relu. Inerte avant S1 : aucune demande d'ajustement n'existe.
 *
 * Sans facture : rien (la facture viendra, ou la commande n'en aura pas). Une
 * facture qui n'est PAS une facture carte (la facture du mois) : aucun avoir
 * automatique — le remboursement d'un bon au compte dit autre chose que la
 * vente (A11), il est signalé au journal et à la cloche. Un montant qui
 * dépasse ce que la facture porte encore (un avoir manuel est passé avant)
 * est signalé de même : jamais un avoir faux, jamais une boucle.
 */
@Injectable()
export class RefundReconciler {
  constructor(
    private readonly invoices: OrderInvoicesReader,
    private readonly refunds: RefundsToCreditReader,
    private readonly links: RefundCreditLinks,
    private readonly requests: OrderInvoiceRequests,
    private readonly orderIds: InvoiceOrderIdsReader,
    private readonly journal: Journal,
    private readonly events: DomainEventPublisher,
    private readonly clock: Clock,
  ) {}

  /** @returns le nombre d'avoirs émis. */
  async reconcile(orderId: string): Promise<number> {
    const unreconciled = (await this.refunds.succeededOf(orderId)).filter((r) => !r.reconciled);
    const pending = await this.noteAdjustments(unreconciled);
    if (pending.length === 0) {
      return 0;
    }
    const pieces = await this.invoices.ofOrder(orderId);
    const invoice = pieces.find((piece) => !piece.isCreditNote);
    if (invoice === undefined) {
      return 0;
    }
    const notes = pieces.filter((piece) => piece.toState().correctedInvoiceId === invoice.id);
    const orders = await this.citedOf(invoice, orderId);
    let issued = 0;
    for (const refund of pending) {
      const outcome = await this.requests.creditNote({
        issuedOn: instantToLocal(this.clock.now()).day,
        corrected: invoice,
        priorCreditNotes: notes,
        orders,
        amountCents: refund.amountCents,
      });
      if (outcome.kind === "not_credited") {
        await this.signal(orderId, invoice, refund, outcome.reason);
        continue;
      }
      await this.links.link(refund.refundId, outcome.creditNote.id, this.clock.now());
      notes.push(outcome.creditNote);
      issued += 1;
    }
    return issued;
  }

  /** Le bon de la commande sur la facture, sa pièce citée au rang de son `invoice_order`. */
  private async citedOf(invoice: Invoice, orderId: string): Promise<readonly CitedOrder[]> {
    const orderIds = (await this.orderIds.orderIdsOf([invoice.id])).get(invoice.id) ?? [];
    const references = invoice.toState().orders;
    return orderIds.flatMap((id, rank) => {
      const reference = references[rank];
      return id === orderId && reference !== undefined ? [{ ...reference, orderId: id }] : [];
    });
  }

  /** Les ajustements rapprochés sans avoir ; rend ce qui en appelle un. */
  private async noteAdjustments(
    refunds: readonly CreditableRefund[],
  ): Promise<readonly CreditableRefund[]> {
    const credited: CreditableRefund[] = [];
    for (const refund of refunds) {
      if (refund.nature === "adjustment") {
        await this.links.noteAdjustment(refund.refundId, this.clock.now());
      } else {
        credited.push(refund);
      }
    }
    return credited;
  }

  /** Le journal dans la transaction ; la cloche par un fait en mémoire. */
  private async signal(
    orderId: string,
    invoice: Invoice,
    refund: CreditableRefund,
    reason: RefundNotCreditedReason,
  ): Promise<void> {
    const [reference] = await this.citedOf(invoice, orderId);
    const orderNumber = reference?.reference ?? orderId;
    await this.journal.append({
      type: "order.refund_not_credited",
      subjectType: "order",
      subjectId: orderId,
      payload: {
        subjectLabel: orderNumber,
        amountCents: refund.amountCents,
        invoice: { id: invoice.id, name: invoice.number },
        reason,
      },
    });
    this.events.publish(
      new RefundNotCreditedEvent(
        orderId,
        orderNumber,
        refund.refundId,
        refund.amountCents,
        invoice.number,
        reason,
      ),
    );
  }
}
