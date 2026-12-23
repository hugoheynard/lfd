import { instantToLocal } from "@lfd/contracts";
import type { InvoiceVatBreakdown } from "@lfd/money";
import { Injectable } from "@nestjs/common";

import { DomainEventPublisher } from "../../../../platform/events/domain-event-publisher.js";
import { Journal } from "../../../../platform/journal/journal.js";
import { Clock } from "../../../../platform/time/clock.js";
import type { Invoice } from "../../../../invoicing/channels/body/index.js";
import { GroupedRefundOrderMissingError } from "../../domain/errors/card-invoice-errors.js";
import { RefundNotCreditedEvent } from "../../domain/events/refund-not-credited.event.js";
import { CardInvoicingReader } from "../../domain/ports/card-invoicing.reader.js";
import type { OrderCreditNotes } from "../../domain/ports/order-credit-notes.js";
import { OrderInvoicesReader } from "../../domain/ports/order-invoices.reader.js";
import {
  RefundCreditLinks,
  RefundsToCreditReader,
  type CreditableRefund,
} from "../../domain/ports/refunds-to-credit.js";
import { InvoiceOrderIdsReader } from "../../domain/ports/invoice-order-links.js";
import { orderCreditablePart } from "../../domain/services/grouped-refund-part.js";
import type { CitedOrder } from "../../domain/services/guarded-order-references.js";
import { simulateInvoiceDossier } from "../../domain/services/invoice-dossier.js";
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
 * **La vente à un particulier** (`plan-factures-des-particuliers.md`, § 2.4) :
 * sa facture, établie sur demande, reprend la vente telle qu'enregistrée. Chaque
 * mouvement de la vente appelle donc son avoir, du montant exact du mouvement —
 * un ajustement d'après la vente compris ; ceux d'avant, que la vente a
 * absorbés, n'en appellent pas.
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
 *
 * Une facture carte REGROUPÉE (acquittée, plusieurs commandes,
 * `plan-facture-carte-regroupee.md`, § 8.2) : l'avoir est plafonné à la
 * **part de la commande** — sa ventilation seule, moins les avoirs qui la
 * citent déjà (`orderCreditablePart`) — et se ventile sur elle seule ; le
 * dernier qui la solde en prend le reste exact. Un remboursement au-delà de
 * sa part est signalé (`exceeds_invoice`), jamais tronqué : celui de la
 * commande A ne consomme pas la part de B. L'émission borne encore l'avoir
 * par ce que toute la facture porte, avoirs de toutes ses commandes comptés.
 */
@Injectable()
export class RefundReconciler implements OrderCreditNotes {
  constructor(
    private readonly invoices: OrderInvoicesReader,
    private readonly refunds: RefundsToCreditReader,
    private readonly links: RefundCreditLinks,
    private readonly requests: OrderInvoiceRequests,
    private readonly orderIds: InvoiceOrderIdsReader,
    private readonly journal: Journal,
    private readonly events: DomainEventPublisher,
    private readonly clock: Clock,
    private readonly cardOrders: CardInvoicingReader,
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
    // Les avoirs qui citent CETTE commande (`invoice_order`).
    const notes = pieces.filter((piece) => piece.toState().correctedInvoiceId === invoice.id);
    const { allNotes, share } = await this.groupedScope(invoice, orderId, notes);
    const orders = await this.citedOf(invoice, orderId);
    let issued = 0;
    for (const refund of pending) {
      const { part, amountCents } = creditedBy(refund, share, notes);
      if (part !== null && amountCents > part.totalCents) {
        await this.signal(orderId, invoice, refund, "exceeds_invoice");
        continue;
      }
      const outcome = await this.requests.creditNote({
        issuedOn: instantToLocal(this.clock.now()).day,
        corrected: invoice,
        priorCreditNotes: allNotes,
        orders,
        amountCents,
        ...(part === null ? {} : { part }),
      });
      if (outcome.kind === "not_credited") {
        await this.signal(orderId, invoice, refund, outcome.reason);
        continue;
      }
      await this.links.link(refund.refundId, outcome.creditNote.id, this.clock.now());
      notes.push(outcome.creditNote);
      if (allNotes !== notes) {
        allNotes.push(outcome.creditNote);
      }
      issued += 1;
    }
    return issued;
  }

  /**
   * Sur une facture regroupée : tous ses avoirs — ceux des autres commandes
   * comptent dans ce que la facture porte encore — et la part de la commande.
   * Sinon : les avoirs de la commande, et aucune part.
   */
  private async groupedScope(
    invoice: Invoice,
    orderId: string,
    notes: Invoice[],
  ): Promise<{ readonly allNotes: Invoice[]; readonly share: InvoiceVatBreakdown | null }> {
    const orderIds = (await this.orderIds.orderIdsOf([invoice.id])).get(invoice.id) ?? [];
    if (!invoice.isPrepaid || orderIds.length < 2) {
      return { allNotes: notes, share: null };
    }
    return {
      allNotes: await this.creditNotesOf(invoice, orderIds),
      share: await this.shareOf(orderId, invoice),
    };
  }

  /** Les avoirs d'une facture regroupée, quelle que soit la commande qu'ils citent. */
  private async creditNotesOf(invoice: Invoice, orderIds: readonly string[]): Promise<Invoice[]> {
    const byId = new Map<string, Invoice>();
    for (const id of orderIds) {
      for (const piece of await this.invoices.ofOrder(id)) {
        if (piece.toState().correctedInvoiceId === invoice.id) {
          byId.set(piece.id, piece);
        }
      }
    }
    return [...byId.values()];
  }

  /** La ventilation de la commande prise seule : ce que sa carte a payé. */
  private async shareOf(orderId: string, invoice: Invoice): Promise<InvoiceVatBreakdown> {
    const candidate = await this.cardOrders.candidate(orderId);
    if (candidate === null) {
      throw new GroupedRefundOrderMissingError(orderId, invoice.number);
    }
    return simulateInvoiceDossier([candidate.frozen]).invoice.vat;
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
      if (refund.retail?.kind === "untracked") {
        continue;
      }
      if (refund.nature === "adjustment" && refund.retail === undefined) {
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

/**
 * Ce qu'un remboursement crédite, et sur quoi il se ventile : le mouvement
 * exact d'une vente à un particulier ; sinon son montant, sur la part de la
 * commande dans une facture regroupée, ou sur toute la facture (`null`).
 */
function creditedBy(
  refund: CreditableRefund,
  share: InvoiceVatBreakdown | null,
  notes: readonly Invoice[],
): { readonly part: InvoiceVatBreakdown | null; readonly amountCents: number } {
  if (refund.retail?.kind === "movement") {
    const { part } = refund.retail;
    return { part, amountCents: part.totalCents };
  }
  const { amountCents } = refund;
  return share === null
    ? { part: null, amountCents }
    : {
        part: orderCreditablePart(
          share,
          notes.map((note) => note.toState().vat),
        ),
        amountCents,
      };
}
