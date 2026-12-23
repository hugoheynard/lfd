import type { z } from "zod";

import type { Prisma } from "../../../platform/database/client/client.js";
import { Invoice } from "../domain/entities/invoice.js";
import {
  INVOICE_BODY_V3,
  type InvoiceBillingPeriod,
  type InvoiceHead,
  type InvoiceState,
} from "../domain/entities/invoice.types.js";
import { UnreadableInvoiceError } from "../domain/errors/invoice-errors.js";
import { budgetCommitmentOf } from "../domain/value-objects/invoice-budget-commitment.js";
import { InvoiceNumber } from "../../numbering/domain/value-objects/invoice-number.js";
import { buyerJson, sellerJson, vatBreakdownJson } from "./invoice-parties-json.js";
import { addressLinesJson, mentionsJson, paymentMeansJson } from "./invoice-json.js";
import {
  addressLinesSchema,
  invoiceBuyerKindSchema,
  invoiceBuyerSchema,
  invoiceMentionsSchema,
  invoicePaymentMeansSchema,
  invoiceSellerSchema,
  invoiceTypeSchema,
  vatBreakdownSchema,
} from "./invoice-json.schema.js";
import {
  INVOICE_BODY_VERSION_V2,
  invoiceDocumentLinesJson,
  invoiceDocumentLinesOf,
} from "../../documents/infrastructure/invoice-document-json.js";
import {
  INVOICE_BODY_VERSION_V3,
  invoiceDocumentBodyV3Json,
  invoiceDocumentBodyV3Of,
} from "../../documents/infrastructure/invoice-document-json-v3.js";
import {
  citedOrdersOf,
  invoiceReferenceCreates,
  type InvoiceReferenceRow,
} from "./invoice-reference.columns.js";

/**
 * Ce que la relecture charge : la ligne, ses pièces citées (ce qui
 * s'imprime), et le numéro de la facture corrigée.
 */
export const INVOICE_ROW_INCLUDE = {
  references: { orderBy: { position: "asc" } },
  corrects: { select: { number: true } },
} as const satisfies Prisma.InvoiceInclude;

export type InvoiceRow = Prisma.InvoiceGetPayload<{ include: typeof INVOICE_ROW_INCLUDE }>;

/**
 * Ce que la relecture lit d'une pièce : ses colonnes, ses pièces citées, et
 * le numéro de la pièce corrigée. Une ligne Prisma (`InvoiceRow`) la
 * satisfait, comme une pièce du canal de la facture (`invoice-records.ts`).
 */
export interface InvoiceSource {
  readonly id: string;
  readonly number: string;
  readonly type: string;
  readonly correctsInvoiceId: string | null;
  readonly corrects: { readonly number: string } | null;
  readonly legalEntityId: string;
  readonly issuingApplication: string;
  readonly buyerKind: string;
  readonly issuedOn: Date;
  readonly dueOn: Date | null;
  readonly seller: unknown;
  readonly buyer: unknown;
  readonly deliveryAddress: unknown;
  readonly vatBreakdown: unknown;
  readonly mentions: unknown;
  readonly paymentMeans: unknown;
  readonly nothingDue: boolean;
  readonly lines: unknown;
  readonly prepaidCents: number | null;
  readonly roundingCents: number;
  readonly paidOn: Date | null;
  readonly budgetCommitmentNumber: string | null;
  readonly budgetCommitmentServiceCode: string | null;
  readonly billingPeriodStart: Date | null;
  readonly billingPeriodEnd: Date | null;
  readonly bodyVersion: number;
  readonly documentKey: string | null;
  readonly documentSha256: string | null;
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
  const number = InvoiceNumber.parse(state.number);
  return {
    id: state.id,
    legalEntityId: state.legalEntityId,
    issuingApplication: state.issuingApplication,
    buyerKind: state.buyerKind,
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
    lines: bodyJsonOf(state),
    vatBreakdown: vatBreakdownJson(state.vat),
    totalHtCents: state.vat.taxableBaseCents,
    totalVatCents: state.vat.vatCents,
    totalTtcCents: state.vat.totalCents,
    ...(state.deliveryAddressLines === null
      ? {}
      : { deliveryAddress: addressLinesJson(state.deliveryAddressLines) }),
    ...(state.paymentMeans === null ? {} : { paymentMeans: paymentMeansJson(state.paymentMeans) }),
    nothingDue: state.nothingDue,
    prepaidCents: state.prepayment?.amountCents ?? null,
    roundingCents: state.prepayment?.roundingCents ?? 0,
    // Figé à l'INSERT (P2) ; l'avoir recopie celui de la facture qu'il corrige.
    budgetCommitmentNumber: nullIfEmpty(state.budgetCommitment?.number),
    budgetCommitmentServiceCode: nullIfEmpty(state.budgetCommitment?.serviceCode),
    paidOn: state.prepayment === null ? null : dayColumn(state.prepayment.paidOn),
    billingPeriodStart:
      state.billingPeriod === undefined ? null : dayColumn(state.billingPeriod.start),
    billingPeriodEnd: state.billingPeriod === undefined ? null : dayColumn(state.billingPeriod.end),
    bodyVersion: state.bodyVersion,
    documentKey: state.documentKey,
    documentSha256: state.documentSha256,
    // Les pièces citées s'écrivent ici, dans la transaction de l'émission :
    // aucun déclencheur ne les recopie d'`invoice_order`.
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

/** Le corps de la pièce → colonne `lines`, au format de sa version. */
function bodyJsonOf(state: InvoiceState): Prisma.InputJsonValue {
  return state.bodyVersion === INVOICE_BODY_V3
    ? invoiceDocumentBodyV3Json(state)
    : invoiceDocumentLinesJson(state.lines);
}

/**
 * Ligne → état. Le corps v2 et le corps v3 se lisent, chacun à son schéma
 * strict ; toute autre forme est illisible plutôt que devinée.
 */
export function toInvoiceState(row: InvoiceSource): InvoiceState {
  const head = toInvoiceHead(row);
  if (row.bodyVersion === INVOICE_BODY_VERSION_V2) {
    const lines = invoiceDocumentLinesOf(row.lines);
    if (lines === null) {
      throw new UnreadableInvoiceError(row.id, "colonne lines hors schéma v2");
    }
    return { ...head, bodyVersion: INVOICE_BODY_VERSION_V2, lines };
  }
  if (row.bodyVersion === INVOICE_BODY_VERSION_V3) {
    const body = invoiceDocumentBodyV3Of(row.lines);
    if (body === null) {
      throw new UnreadableInvoiceError(row.id, "colonne lines hors schéma v3");
    }
    return { ...head, bodyVersion: INVOICE_BODY_V3, ...body };
  }
  throw new UnreadableInvoiceError(row.id, `forme ${String(row.bodyVersion)} inconnue`);
}

/** Le CHECK `invoice_billing_period` tient les deux jours ensemble. */
function billingPeriodOf(row: InvoiceSource): { readonly billingPeriod?: InvoiceBillingPeriod } {
  const { billingPeriodStart: start, billingPeriodEnd: end } = row;
  return start === null || end === null
    ? {}
    : { billingPeriod: { start: dayOf(start), end: dayOf(end) } };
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
    issuingApplication: row.issuingApplication,
    buyerKind: read(invoiceBuyerKindSchema, row.buyerKind, "buyer_kind"),
    issuedOn: dayOf(row.issuedOn),
    dueOn: row.dueOn === null ? null : dayOf(row.dueOn),
    seller: read(invoiceSellerSchema, row.seller, "seller"),
    buyer: read(invoiceBuyerSchema, row.buyer, "buyer"),
    deliveryAddressLines:
      row.deliveryAddress === null
        ? null
        : read(addressLinesSchema, row.deliveryAddress, "delivery_address"),
    orders: citedOrdersOf(row.id, row.references),
    ...billingPeriodOf(row),
    vat: read(vatBreakdownSchema, row.vatBreakdown, "vat_breakdown"),
    mentions: read(invoiceMentionsSchema, row.mentions, "mentions"),
    paymentMeans:
      row.paymentMeans === null
        ? null
        : read(invoicePaymentMeansSchema, row.paymentMeans, "payment_means"),
    nothingDue: row.nothingDue,
    prepayment:
      row.prepaidCents === null || row.paidOn === null
        ? null
        : {
            amountCents: row.prepaidCents,
            paidOn: dayOf(row.paidOn),
            roundingCents: row.roundingCents,
          },
    budgetCommitment: budgetCommitmentOf(
      row.budgetCommitmentNumber,
      row.budgetCommitmentServiceCode,
    ),
    documentKey: row.documentKey,
    documentSha256: row.documentSha256,
  };
}
