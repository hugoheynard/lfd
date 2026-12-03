import type { z } from "zod";

import type { Prisma } from "../../../platform/database/client/client.js";
import { Invoice } from "../domain/entities/invoice.js";
import type {
  InvoiceHead,
  InvoiceState,
  InvoiceStateV1,
} from "../domain/entities/invoice.types.js";
import { UnreadableInvoiceError } from "../domain/errors/invoice-errors.js";
import { budgetCommitmentOf } from "../domain/value-objects/invoice-budget-commitment.js";
import { InvoiceNumber } from "../domain/value-objects/invoice-number.js";
import { buyerJson, sellerJson, vatBreakdownJson } from "./billing-statement-json.js";
import { vatBreakdownSchema } from "./billing-statement-json.schema.js";
import {
  addressLinesJson,
  INVOICE_BODY_VERSION,
  mentionsJson,
  paymentMeansJson,
} from "./invoice-json.js";
import {
  addressLinesSchema,
  invoiceBuyerSchema,
  invoiceLinesSchema,
  invoiceMentionsSchema,
  invoicePaymentMeansSchema,
  invoiceSellerSchema,
  invoiceTypeSchema,
} from "./invoice-json.schema.js";
import {
  INVOICE_BODY_VERSION_V2,
  invoiceDocumentLinesJson,
  invoiceDocumentLinesOf,
} from "./invoice-document-json.js";
import { invoiceFreeDeliveryColumn } from "./invoice-free-delivery.columns.js";
import {
  citedOrdersOf,
  invoiceReferenceCreates,
  type InvoiceOrderLink,
  type InvoiceReferenceRow,
} from "./invoice-reference.columns.js";

/**
 * Ce que la relecture charge : la ligne, ses bons (leur commande), ses pièces
 * citées (ce qui s'imprime), et le numéro de la facture corrigée.
 */
export const INVOICE_ROW_INCLUDE = {
  orders: { orderBy: { position: "asc" }, select: { orderId: true, position: true } },
  references: { orderBy: { position: "asc" } },
  corrects: { select: { number: true } },
} as const satisfies Prisma.InvoiceInclude;

export type InvoiceRow = Prisma.InvoiceGetPayload<{ include: typeof INVOICE_ROW_INCLUDE }>;

/**
 * Ce que la relecture lit d'une pièce : ses colonnes, ses bons (leur
 * commande), ses pièces citées, et le numéro de la pièce corrigée. Une ligne
 * Prisma (`InvoiceRow`) la satisfait, comme une pièce du canal de la facture
 * complétée de ses bons (`invoice-records.ts`).
 */
export interface InvoiceSource {
  readonly id: string;
  readonly number: string;
  readonly type: string;
  readonly correctsInvoiceId: string | null;
  readonly corrects: { readonly number: string } | null;
  readonly legalEntityId: string;
  readonly issuedOn: Date;
  readonly dueOn: Date | null;
  readonly seller: unknown;
  readonly buyer: unknown;
  readonly deliveryAddress: unknown;
  readonly vatBreakdown: unknown;
  readonly mentions: unknown;
  readonly paymentMeans: unknown;
  readonly lines: unknown;
  readonly prepaidCents: number | null;
  readonly paidOn: Date | null;
  readonly budgetCommitmentNumber: string | null;
  readonly budgetCommitmentServiceCode: string | null;
  readonly bodyVersion: number;
  readonly documentKey: string | null;
  readonly documentSha256: string | null;
  readonly orders: readonly InvoiceOrderLink[];
  readonly references: readonly InvoiceReferenceRow[];
}

/** Un jour local écrit à minuit UTC : la colonne est un DATE, sans fuseau. */
function dayColumn(day: string): Date {
  return new Date(`${day}T00:00:00.000Z`);
}

function dayOf(column: Date): string {
  return column.toISOString().slice(0, 10);
}

/** Une colonne nullable : la chaîne vide (ou l'absence) s'écrit NULL. */
function nullIfEmpty(value: string | undefined): string | null {
  return value === undefined || value === "" ? null : value;
}

/** Agrégat → données de création, bons compris. Le numéro se redécompose en préfixe, année et rang. */
export function toInvoiceCreate(invoice: Invoice): Prisma.InvoiceUncheckedCreateInput {
  const state = invoice.toState();
  // Une pièce naît au corps v2 (`plan-bloc-invoicing.md`, § 5) ; une v1 ne
  // vient que d'une relecture, et ne se réécrit jamais.
  if (state.bodyVersion !== INVOICE_BODY_VERSION_V2) {
    throw new UnreadableInvoiceError(state.id, "un corps v1 ne s'émet plus");
  }
  const number = InvoiceNumber.parse(state.number);
  return {
    id: state.id,
    legalEntityId: state.legalEntityId,
    number: state.number,
    invoicePrefix: number.prefix,
    year: number.year,
    rank: number.sequence,
    type: state.type,
    correctsInvoiceId: state.correctedInvoiceId,
    issuedOn: dayColumn(state.issuedOn),
    dueOn: state.dueOn === null ? null : dayColumn(state.dueOn),
    seller: sellerJson(state.seller),
    buyer: buyerJson(state.buyer),
    payerCompanyId: state.buyer.companyId,
    mentions: mentionsJson(state.mentions),
    lines: invoiceDocumentLinesJson(state.lines),
    vatBreakdown: vatBreakdownJson(state.vat),
    totalHtCents: state.vat.taxableBaseCents,
    totalVatCents: state.vat.vatCents,
    totalTtcCents: state.vat.totalCents,
    ...(state.deliveryAddressLines === null
      ? {}
      : { deliveryAddress: addressLinesJson(state.deliveryAddressLines) }),
    ...(state.paymentMeans === null ? {} : { paymentMeans: paymentMeansJson(state.paymentMeans) }),
    prepaidCents: state.prepayment?.amountCents ?? null,
    // Figé à l'INSERT (P2) ; l'avoir recopie celui de la facture qu'il corrige.
    budgetCommitmentNumber: nullIfEmpty(state.budgetCommitment?.number),
    budgetCommitmentServiceCode: nullIfEmpty(state.budgetCommitment?.serviceCode),
    paidOn: state.prepayment === null ? null : dayColumn(state.prepayment.paidOn),
    bodyVersion: INVOICE_BODY_VERSION_V2,
    documentKey: state.documentKey,
    documentSha256: state.documentSha256,
    orders: {
      create: state.orders.map((order, position) => ({
        position,
        orderId: order.orderId,
        orderNumber: order.reference,
        receivedOn: order.receivedOn === null ? null : dayColumn(order.receivedOn),
        deliveryNoteNumbers: [...(order.deliveryNoteNumbers ?? [])],
        freeDelivery: invoiceFreeDeliveryColumn(order.freeDelivery),
        // Figés à l'INSERT, tenus par `invoice_order_immutable` (§ 5) ; le HT
        // est NULL sur un avoir (§ 5), qui ne le porte pas.
        externalOrderNumber: order.externalOrderNumber ?? null,
        pretaxCents: order.pretaxCents ?? null,
      })),
    },
    // Écrites dans la même transaction que les bons : le déclencheur de
    // transition n'a alors rien à faire.
    references: { create: invoiceReferenceCreates(state.orders) },
  };
}

/**
 * Ligne → agrégat, par `Invoice.restore` (forme et totaux revalidés).
 *
 * @throws {UnreadableInvoiceError} forme inconnue, ou JSON hors schéma.
 */
export function toInvoice(row: InvoiceSource): Invoice {
  return Invoice.restore(toInvoiceState(row));
}

/**
 * Ligne → état, en v1 ou en v2 (`body_version`) : la tête et les pièces
 * citées se lisent de même ; seules les lignes changent de forme.
 */
export function toInvoiceState(row: InvoiceSource): InvoiceState {
  const head = toInvoiceHead(row);
  if (row.bodyVersion === INVOICE_BODY_VERSION) {
    return { ...head, lines: v1LinesOf(row) };
  }
  if (row.bodyVersion === INVOICE_BODY_VERSION_V2) {
    const lines = invoiceDocumentLinesOf(row.lines);
    if (lines === null) {
      throw new UnreadableInvoiceError(row.id, "colonne lines hors schéma v2");
    }
    return { ...head, bodyVersion: INVOICE_BODY_VERSION_V2, lines };
  }
  throw new UnreadableInvoiceError(row.id, `forme ${String(row.bodyVersion)} inconnue`);
}

function v1LinesOf(row: InvoiceSource): InvoiceStateV1["lines"] {
  const parsed = invoiceLinesSchema.safeParse(row.lines);
  if (!parsed.success) {
    throw new UnreadableInvoiceError(row.id, "colonne lines hors schéma");
  }
  return parsed.data.map(({ priceDiscount, substitution, ...line }) => ({
    ...line,
    ...(priceDiscount === undefined ? {} : { priceDiscount }),
    ...(substitution === undefined ? {} : { substitution }),
  }));
}

function toInvoiceHead(row: InvoiceSource): InvoiceHead {
  const read = <T>(schema: z.ZodType<T>, value: unknown, field: string): T => {
    const parsed = schema.safeParse(value);
    if (!parsed.success) {
      throw new UnreadableInvoiceError(row.id, `colonne ${field} hors schéma`);
    }
    return parsed.data;
  };
  return {
    id: row.id,
    number: row.number,
    type: read(invoiceTypeSchema, row.type, "type"),
    correctedInvoiceId: row.correctsInvoiceId,
    correctedInvoiceNumber: row.corrects?.number ?? null,
    legalEntityId: row.legalEntityId,
    issuedOn: dayOf(row.issuedOn),
    dueOn: row.dueOn === null ? null : dayOf(row.dueOn),
    seller: read(invoiceSellerSchema, row.seller, "seller"),
    buyer: read(invoiceBuyerSchema, row.buyer, "buyer"),
    deliveryAddressLines:
      row.deliveryAddress === null
        ? null
        : read(addressLinesSchema, row.deliveryAddress, "delivery_address"),
    orders: citedOrdersOf(row.id, row.orders, row.references),
    vat: read(vatBreakdownSchema, row.vatBreakdown, "vat_breakdown"),
    mentions: read(invoiceMentionsSchema, row.mentions, "mentions"),
    paymentMeans:
      row.paymentMeans === null
        ? null
        : read(invoicePaymentMeansSchema, row.paymentMeans, "payment_means"),
    prepayment:
      row.prepaidCents === null || row.paidOn === null
        ? null
        : { amountCents: row.prepaidCents, paidOn: dayOf(row.paidOn) },
    budgetCommitment: budgetCommitmentOf(
      row.budgetCommitmentNumber,
      row.budgetCommitmentServiceCode,
    ),
    documentKey: row.documentKey,
    documentSha256: row.documentSha256,
  };
}
