import { Injectable } from "@nestjs/common";
import { instantToLocal } from "@lfd/contracts";

import { BANK_CARD } from "../../../../invoicing/channels/body/index.js";
import { InvoiceRequestRefusedError } from "../../../../invoicing/channels/requests/index.js";
import { IdGenerator } from "../../../../platform/id/id-generator.js";
import { BusinessError, DomainError } from "../../../../platform/shared/errors/app-error.js";
import { PurchaseLocks } from "../../purchase/application/purchase-locks.js";
import type { PurchaseSnapshot } from "../../purchase/domain/purchase.js";
import { PurchaseTicketsReader } from "../../refunds/domain/ports/purchase-tickets.reader.js";
import type { BillingDetailsState } from "../../selection/domain/billing-details.js";
import { SelectionReader } from "../../selection/domain/ports/selection.reader.js";
import type { Ticket } from "../../tickets/domain/ticket.js";
import { PurchaseInvoiceLedger } from "../domain/ports/purchase-invoice-ledger.js";
import { PurchaseInvoiceReader } from "../domain/ports/purchase-invoice.reader.js";
import { purchaseInvoiceBody, type InvoicedTicket } from "../domain/purchase-invoice-body.js";
import { purchaseInvoiceBuyer } from "../domain/purchase-invoice-buyer.js";
import { phraseOfInvoiceRefusal } from "../domain/invoice-refusal-phrases.js";
import { EventInvoiceRequests } from "./event-invoice-requests.js";
import { PurchaseCreditNotes } from "./purchase-credit-notes.js";

/** Ce que l'émission a fait de la commande. */
export type PurchaseInvoicingOutcome =
  | { readonly kind: "issued"; readonly invoiceId: string }
  | { readonly kind: "already_issued"; readonly invoiceId: string }
  | { readonly kind: "refused"; readonly reasons: readonly string[] }
  /** Une commande sans billet payé (ouverte, payée sans place, remboursée à la main) : pas de facture. */
  | { readonly kind: "not_invoiced" };

/** Une commande dont la facture se demande : payée avec ses billets, ou rendue ensuite par `payment`. */
const INVOICED_STATES: ReadonlySet<PurchaseSnapshot["state"]> = new Set(["paid", "refunded"]);

/**
 * **La facture d'une commande** (`plan-e5.md`, § 12.5), dans la transaction
 * de l'appelant — jamais celle de l'encaissement. L'ordre des verrous est
 * celui du remboursement, prolongé : l'événement en partage, la commande,
 * puis le compteur de numérotation de la société, pris par `invoicing` en
 * dernier.
 *
 * Une ligne par billet d'origine (un réémis au report ne se refacture pas),
 * au prix payé et au taux imprimés ; l'acheteur à son nom ou à celui de sa
 * société ; payée par carte, acquittée à l'encaissement. Les remboursements
 * décidés avant l'émission reçoivent leur avoir dans la même transaction.
 *
 * **Un refus n'arrête rien** : ni l'argent ni les billets ne bougent ; la
 * commande entre dans « Factures à reprendre » avec ses refus en phrases, et
 * se reprend une fois la fiche corrigée. Un refus est levé avant le numéro :
 * la transaction reste saine pour l'écrire.
 */
@Injectable()
export class PurchaseInvoicing {
  constructor(
    private readonly locks: PurchaseLocks,
    private readonly selections: SelectionReader,
    private readonly purchaseTickets: PurchaseTicketsReader,
    private readonly reader: PurchaseInvoiceReader,
    private readonly ledger: PurchaseInvoiceLedger,
    private readonly requests: EventInvoiceRequests,
    private readonly creditNotes: PurchaseCreditNotes,
    private readonly ids: IdGenerator,
  ) {}

  /** @throws {PurchaseNotFoundError} aucune commande sous cet identifiant. */
  async invoice(purchaseId: string, at: Date): Promise<PurchaseInvoicingOutcome> {
    const { purchase } = await this.locks.lock(purchaseId);
    const snapshot = purchase.snapshot();
    if (!INVOICED_STATES.has(snapshot.state) || snapshot.paidAt === null) {
      return { kind: "not_invoiced" };
    }
    const existing = await this.reader.invoiceOf(purchaseId, snapshot.legalEntityId);
    if (existing !== null) {
      return { kind: "already_issued", invoiceId: existing };
    }
    let invoiceId: string;
    try {
      invoiceId = await this.issue(snapshot, snapshot.paidAt, at);
    } catch (error: unknown) {
      const reasons = refusalReasonsOf(error);
      if (reasons === null) {
        throw error;
      }
      const { legalEntityId, eventId } = snapshot;
      await this.ledger.recordRefused({ purchaseId, legalEntityId, eventId, reasons, at });
      return { kind: "refused", reasons };
    }
    // Après le numéro : un refus ici défait la transaction, et le relais rejoue.
    await this.creditNotes.creditOutstanding(purchaseId, snapshot.legalEntityId, invoiceId, at);
    return { kind: "issued", invoiceId };
  }

  private async issue(purchase: PurchaseSnapshot, paidAt: Date, at: Date): Promise<string> {
    const billing = await this.billingOf(purchase);
    const originals = await this.originalTickets(purchase);
    const body = purchaseInvoiceBody(originals.map(invoicedTicketOf), purchase.totalCents);
    const { kind, buyer } = purchaseInvoiceBuyer(purchase.id, purchase.name, billing);
    const issuedOn = instantToLocal(at).day;
    const days = originals.map((ticket) => instantToLocal(ticket.snapshot().print.startsAt).day);
    const invoice = await this.requests.issue({
      id: this.ids.next(),
      legalEntityId: purchase.legalEntityId,
      buyerKind: kind,
      issuedOn,
      dueOn: issuedOn,
      buyer,
      deliveryAddressLines: null,
      lines: body.lines,
      allowanceChargeReasons: [],
      vat: body.vat,
      paymentMeans: { code: BANK_CARD },
      // Un seul paiement par commande, et le corps retombe sur son total : aucun arrondi.
      prepayment: {
        amountCents: purchase.totalCents,
        paidOn: instantToLocal(paidAt).day,
        roundingCents: 0,
      },
      deliveryPeriod: { start: earliest(days, issuedOn), end: latest(days, issuedOn) },
    });
    await this.ledger.recordIssued({
      purchaseId: purchase.id,
      legalEntityId: purchase.legalEntityId,
      eventId: purchase.eventId,
      invoiceId: invoice.id,
      at,
    });
    return invoice.id;
  }

  /** @throws {MissingBillingError} la sélection n'a pas d'adresse : une commande d'avant la règle. */
  private async billingOf(purchase: PurchaseSnapshot): Promise<BillingDetailsState> {
    const billing = (await this.selections.byId(purchase.selectionId))?.billing ?? null;
    if (billing === null) {
      throw new MissingBillingError();
    }
    return billing;
  }

  /** Les billets émis par la commande ; leurs réémis au report ne se refacturent pas. */
  private async originalTickets(purchase: PurchaseSnapshot): Promise<readonly Ticket[]> {
    const { tickets } = await this.purchaseTickets.ofPurchase(purchase.id, purchase.legalEntityId);
    return tickets.filter((ticket) => ticket.reissuedFrom === null);
  }
}

/** Une commande payée avant que l'adresse ne soit demandée : la facture attend qu'on la donne. */
export class MissingBillingError extends DomainError {
  constructor() {
    super(
      "folie_event.invoice.billing_missing",
      "L'acheteur n'a pas donné d'adresse de facturation : la facture ne s'émet pas sans elle.",
    );
  }
}

/**
 * Les refus que « Factures à reprendre » retient — tous levés avant le
 * numéro, la transaction encore saine : les codes de la demande, le corps
 * impossible, et ce que la composition du vendeur refuse sans code (le
 * compte créancier). `null` : une autre panne, qui remonte.
 */
function refusalReasonsOf(error: unknown): readonly string[] | null {
  if (error instanceof InvoiceRequestRefusedError) {
    return error.refusals.map(phraseOfInvoiceRefusal);
  }
  return error instanceof DomainError || error instanceof BusinessError ? [error.message] : null;
}

function invoicedTicketOf(ticket: Ticket): InvoicedTicket {
  const { print } = ticket.snapshot();
  const day = instantToLocal(print.startsAt).day;
  return {
    label: `${print.ticketTypeName.fr} — ${print.eventTitle.fr}, ${day}`,
    priceCents: print.priceCents,
    vatRatePercent: print.vatRatePercent ?? null,
  };
}

function earliest(days: readonly string[], fallback: string): string {
  return [...days].sort()[0] ?? fallback;
}

function latest(days: readonly string[], fallback: string): string {
  return [...days].sort().at(-1) ?? fallback;
}
