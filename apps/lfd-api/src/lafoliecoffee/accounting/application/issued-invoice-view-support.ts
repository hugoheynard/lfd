import type {
  IssuedInvoiceSummaryView,
  IssuedInvoiceView,
  IssuedInvoicesView,
  OrderInvoicesView,
} from "@lfd/contracts";
import type { InvoiceVatPart } from "@lfd/money";

import type { Invoice } from "../../../invoicing/channels/body/index.js";
import { mandateReferenceOf, type InvoiceState } from "../../../invoicing/channels/body/index.js";
import { InvoiceNotFoundError } from "../domain/errors/invoice-access-errors.js";
import type { InvoiceOrderIdsReader } from "../domain/ports/invoice-order-links.js";
import type { InvoicePeriodsReader } from "../domain/ports/invoice-periods.reader.js";
import type { InvoiceTransferSettlementReader } from "../domain/ports/invoice-transfer-settlement.reader.js";
import {
  invoiceOfRecord,
  invoicesOfRecords,
  type InvoiceById,
  type PayerInvoices,
} from "../../../invoicing/channels/readings/index.js";
import type { OrderInvoicesReader } from "../domain/ports/order-invoices.reader.js";
import type { BillingCycle } from "../domain/services/billing-cycle.js";
import type { ChorusStandings } from "../../../invoicing/channels/readings/index.js";
import { dueFactsOf, lineMentionsOf } from "../../../invoicing/channels/documents/index.js";
import { periodLabelOf, periodMonthOf } from "../domain/services/invoicing-closures.js";
import {
  effectiveDueOn,
  type ChorusDepositStanding,
} from "../../../invoicing/channels/documents/index.js";
import { chorusStatusViewOf } from "../../../invoicing/channels/readings/index.js";

/** Les ports qu'une lecture de facture appelle. */
export interface IssuedInvoiceReaders {
  readonly periods: InvoicePeriodsReader;
  /** Le dépôt Chorus des pièces publiques : leur échéance effective (T3′). */
  readonly chorus: ChorusStandings;
  /** Les commandes de chaque pièce (`invoice_order`). */
  readonly orderIds: InvoiceOrderIdsReader;
}

/** Ce que la vue d'UNE pièce lit en plus : son mois facturé, et le virement qui l'a réglée. */
export interface InvoiceDetailReaders {
  readonly periods: InvoicePeriodsReader;
  readonly transfers: InvoiceTransferSettlementReader;
  readonly chorus: ChorusStandings;
  readonly orderIds: InvoiceOrderIdsReader;
}

/**
 * **Les factures d'un payeur légal**, les plus récentes d'abord — numéro
 * décroissant, l'ordre chronologique de la séquence (E2). Le mur est
 * `payer_company_id` — la fiche staff d'une société ; « Mes factures » d'un
 * client a sa vue à lui (`my-invoices-view-support.ts`), qui voit aussi les
 * pièces de ses bons et leur règlement.
 */
export async function issuedInvoicesOf(
  readers: IssuedInvoiceReaders & { readonly payerInvoices: PayerInvoices },
  payerCompanyId: string,
): Promise<IssuedInvoicesView> {
  const records = await readers.payerInvoices.of({ payerRef: payerCompanyId, alsoIds: [] });
  return invoicesViewOf(readers, await invoicesOfRecords(records));
}

/** Des pièces déjà lues (dans l'ordre des numéros), les plus récentes d'abord, avec leur mois facturé. */
async function invoicesViewOf(
  readers: IssuedInvoiceReaders,
  read: readonly Invoice[],
): Promise<IssuedInvoicesView> {
  const invoices = [...read].reverse();
  const ids = invoices.map((invoice) => invoice.id);
  const [periods, standings, orderIds] = await Promise.all([
    readers.periods.periodsOf(ids),
    readers.chorus.of(ids),
    readers.orderIds.orderIdsOf(ids),
  ]);
  return {
    invoices: invoices.map((invoice) =>
      summaryOf(
        invoice,
        periods.get(invoice.id) ?? null,
        standings.get(invoice.id) ?? null,
        orderIds.get(invoice.id) ?? [],
      ),
    ),
  };
}

/** Une pièce déjà lue (et déjà passée au mur), avec son mois facturé. */
export async function invoiceViewOf(
  readers: InvoiceDetailReaders,
  invoice: Invoice,
): Promise<IssuedInvoiceView> {
  const [periods, settledByTransferOn, standings, orderIds] = await Promise.all([
    readers.periods.periodsOf([invoice.id]),
    readers.transfers.receivedOnOf(invoice.id),
    readers.chorus.of([invoice.id]),
    readers.orderIds.orderIdsOf([invoice.id]),
  ]);
  return detailOf(invoice, {
    period: periods.get(invoice.id) ?? null,
    settledByTransferOn,
    standing: standings.get(invoice.id) ?? null,
    orderIds: orderIds.get(invoice.id) ?? [],
  });
}

/**
 * Une pièce, et son mois facturé. `payerCompanyId` donné : refusée (404)
 * quand elle n'est pas adressée à cette société.
 *
 * @throws {InvoiceNotFoundError}
 */
export async function issuedInvoiceOf(
  readers: IssuedInvoiceReaders & InvoiceDetailReaders & { readonly invoiceById: InvoiceById },
  invoiceId: string,
  payerCompanyId: string | null,
): Promise<IssuedInvoiceView> {
  const invoice = await invoiceOfRecord(await readers.invoiceById.byId(invoiceId));
  if (
    invoice === null ||
    (payerCompanyId !== null && invoice.toState().buyer.companyId !== payerCompanyId)
  ) {
    throw new InvoiceNotFoundError(invoiceId);
  }
  return invoiceViewOf(readers, invoice);
}

/**
 * **La facture et les avoirs d'une commande** (lot E5c), dans l'ordre des
 * numéros — pour la fiche commande du back-office.
 */
export async function orderInvoicesOf(
  readers: {
    readonly invoices: OrderInvoicesReader;
    readonly periods: InvoicePeriodsReader;
    readonly chorus: ChorusStandings;
    readonly orderIds: InvoiceOrderIdsReader;
  },
  orderId: string,
): Promise<OrderInvoicesView> {
  const invoices = await readers.invoices.ofOrder(orderId);
  return invoicesViewOf(readers, [...invoices].reverse());
}

/**
 * Le résumé partagé d'une pièce — la fiche, la commande, et « Mes factures »
 * qui l'étend. `dueOn` est l'échéance imprimée ; `effectiveDueOn` celle qui
 * juge le règlement (T3′), et `chorus` l'état du dépôt d'une facture publique.
 */
export function summaryOf(
  invoice: Invoice,
  period: BillingCycle | null,
  standing: ChorusDepositStanding | null,
  orderIds: readonly string[],
): IssuedInvoiceSummaryView {
  const state = invoice.toState();
  const facts = dueFactsOf(state);
  return {
    invoiceId: state.id,
    number: state.number,
    kind: invoice.isCreditNote ? "credit_note" : "invoice",
    correctedInvoiceNumber: state.correctedInvoiceNumber,
    issuedOn: state.issuedOn,
    dueOn: state.dueOn,
    effectiveDueOn: effectiveDueOn(facts, standing),
    chorus: chorusStatusViewOf(facts, standing),
    period: period === null ? null : periodMonthOf(period.closesAt),
    periodClosesAt: period === null ? null : period.closesAt.toISOString(),
    periodLabel: period === null ? null : periodLabelOf(period),
    orderIds: [...orderIds],
    totalHtCents: state.vat.taxableBaseCents,
    totalVatCents: state.vat.vatCents,
    totalTtcCents: state.vat.totalCents,
    documentAvailable: state.documentKey !== null,
  };
}

const sum = (parts: readonly InvoiceVatPart[]): number =>
  parts.reduce((total, part) => total + part.amountCents, 0);

/** Le vendeur sans son IBAN ni son BIC : une facture se lit, elle ne fait pas virer. */
function detailOf(
  invoice: Invoice,
  read: {
    readonly period: BillingCycle | null;
    readonly settledByTransferOn: string | null;
    readonly standing: ChorusDepositStanding | null;
    readonly orderIds: readonly string[];
  },
): IssuedInvoiceView {
  const { period, settledByTransferOn, standing } = read;
  const state = invoice.toState();
  const { seller, buyer, vat, mentions } = state;
  return {
    ...summaryOf(invoice, period, standing, read.orderIds),
    payerCompanyId: buyer.companyId,
    seller: {
      name: seller.name,
      legalForm: seller.legalForm,
      siren: seller.siren,
      vatNumber: seller.vatNumber,
      rcs: seller.rcs,
      shareCapitalCents: seller.shareCapitalCents,
      addressLines: seller.addressLines,
    },
    buyer: {
      name: buyer.name,
      legalForm: buyer.legalForm,
      siren: buyer.siren,
      vatNumber: buyer.vatNumber,
      billingAddressLines: buyer.billingAddressLines,
    },
    orders: state.orders.map((order) => ({
      reference: order.reference,
      receivedOn: order.receivedOn,
    })),
    lines: lineViewsOf(state),
    vat: {
      categories: vat.categories.map((category) => ({
        rate: category.rate,
        goodsHtCents: category.goodsHtCents,
        allowancesCents: sum(category.allowances),
        chargesCents: sum(category.charges),
        taxableBaseCents: category.taxableBaseCents,
        vatCents: category.vatCents,
      })),
      goodsHtCents: vat.goodsHtCents,
      allowancesCents: vat.allowancesCents,
      chargesCents: vat.chargesCents,
    },
    mentions: {
      latePenaltyRateBasisPoints: mentions.latePenaltyRateBasisPoints,
      recoveryIndemnityCents: mentions.recoveryIndemnityCents,
      earlyPaymentDiscount: mentions.earlyPaymentDiscount,
    },
    mandateReference: mandateReferenceOf(state.paymentMeans),
    paidOn: state.prepayment?.paidOn ?? null,
    settledByTransferOn,
  };
}

/** Les lignes dans la forme du contrat — une référence d'article absente se sert vide. */
function lineViewsOf(state: InvoiceState): IssuedInvoiceView["lines"] {
  return state.lines.map((line) => ({
    ...mentionOf(lineMentionsOf(line)),
    sku: line.itemReference ?? "",
    label: line.label,
    unitCode: line.unitCode,
    quantityThousandths: line.quantityThousandths,
    unitPriceMillicents: line.unitPriceMillicents,
    vatRate: line.vatRate,
    amountCents: line.amountCents,
  }));
}

/** Absente quand la facture ne dit rien de plus sous la ligne. */
function mentionOf(mentions: readonly string[]): { readonly mention?: string } {
  return mentions.length === 0 ? {} : { mention: mentions.join(" · ") };
}
