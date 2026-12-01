import type { z } from "zod";

import type { Prisma } from "../../../platform/database/client/client.js";
import { Invoice } from "../domain/entities/invoice.js";
import type { InvoiceState } from "../domain/entities/invoice.types.js";
import { UnreadableInvoiceError } from "../domain/errors/invoice-errors.js";
import { budgetCommitmentOf } from "../domain/value-objects/invoice-budget-commitment.js";
import { InvoiceNumber } from "../domain/value-objects/invoice-number.js";
import { buyerJson, sellerJson, vatBreakdownJson } from "./billing-statement-json.js";
import { vatBreakdownSchema } from "./billing-statement-json.schema.js";
import {
  addressLinesJson,
  INVOICE_BODY_VERSION,
  invoiceLinesJson,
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
  invoiceFreeDeliveryColumn,
  invoiceFreeDeliveryColumnSchema,
  invoiceFreeDeliveryOfColumn,
} from "./invoice-free-delivery.columns.js";

/** Ce que la relecture charge : la ligne, ses bons, et le numéro de la facture corrigée. */
export const INVOICE_ROW_INCLUDE = {
  orders: { orderBy: { position: "asc" } },
  corrects: { select: { number: true } },
} as const satisfies Prisma.InvoiceInclude;

export type InvoiceRow = Prisma.InvoiceGetPayload<{ include: typeof INVOICE_ROW_INCLUDE }>;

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
    lines: invoiceLinesJson(state.lines),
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
    bodyVersion: INVOICE_BODY_VERSION,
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
  };
}

/**
 * Ligne → agrégat, par `Invoice.restore` (forme et totaux revalidés).
 *
 * @throws {UnreadableInvoiceError} forme inconnue, ou JSON hors schéma.
 */
export function toInvoice(row: InvoiceRow): Invoice {
  if (row.bodyVersion !== INVOICE_BODY_VERSION) {
    throw new UnreadableInvoiceError(row.id, `forme ${String(row.bodyVersion)} inconnue`);
  }
  return Invoice.restore(toInvoiceState(row));
}

function toInvoiceState(row: InvoiceRow): InvoiceState {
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
    orders: row.orders.map((order) => ({
      orderId: order.orderId,
      reference: order.orderNumber,
      receivedOn: order.receivedOn === null ? null : dayOf(order.receivedOn),
      // Vide sur une pièce d'avant E6c2 : la ligne de référence ne cite alors aucun BL.
      ...(order.deliveryNoteNumbers.length === 0
        ? {}
        : { deliveryNoteNumbers: order.deliveryNoteNumbers }),
      // NULL sur une pièce sans livraison offerte, ou émise avant : elle n'en dit rien.
      ...(order.freeDelivery === null
        ? {}
        : {
            freeDelivery: invoiceFreeDeliveryOfColumn(
              read(
                invoiceFreeDeliveryColumnSchema,
                order.freeDelivery,
                "invoice_order.free_delivery",
              ),
            ),
          }),
      // NULL sur une pièce d'avant la colonne : elle n'en dit rien.
      ...(order.externalOrderNumber === null
        ? {}
        : { externalOrderNumber: order.externalOrderNumber }),
      ...(order.pretaxCents === null ? {} : { pretaxCents: order.pretaxCents }),
    })),
    lines: read(invoiceLinesSchema, row.lines, "lines").map(
      ({ priceDiscount, substitution, ...line }) => ({
        ...line,
        ...(priceDiscount === undefined ? {} : { priceDiscount }),
        ...(substitution === undefined ? {} : { substitution }),
      }),
    ),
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
