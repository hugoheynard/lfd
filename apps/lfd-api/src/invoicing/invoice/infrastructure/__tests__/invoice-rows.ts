import { z } from "zod";

import { Prisma } from "../../../../platform/database/client/client.js";
import type { InvoiceRecord } from "../../../channels/readings/invoice-record.js";
import type { Invoice } from "../../domain/entities/invoice.js";
import { toInvoiceCreate, type InvoiceRow } from "../invoice.mapper.js";

/**
 * Une pièce, telle que la base la rendrait après son écriture : la ligne
 * Prisma (`rowOf`) et l'enregistrement des lectures nommées (`recordOf`).
 * Les deux passent par le vrai mapper d'écriture : un doublé ne rend jamais
 * une forme que l'émission n'écrirait pas.
 */

/** Ce que Postgres rend d'un `jsonb` : la valeur écrite, relue sans cast. */
function stored(value: unknown): Prisma.JsonValue {
  return value === undefined ? null : z.json().parse(JSON.parse(JSON.stringify(value)));
}

/** Une colonne `jsonb` nullable : `Prisma.DbNull` s'écrit NULL. */
function storedOrNull(value: unknown): Prisma.JsonValue {
  return value === undefined || value === Prisma.DbNull ? null : stored(value);
}

function dateOf(value: string | Date | null | undefined): Date | null {
  return value === null || value === undefined ? null : new Date(value);
}

/** La ligne que la base rendrait après `create` — pièces citées dans leur rang d'écriture. */
export function rowOf(invoice: Invoice, correctsNumber: string | null = null): InvoiceRow {
  const data = toInvoiceCreate(invoice);
  const cited = data.references?.create;
  const references = Array.isArray(cited) ? cited : [];
  return {
    id: data.id,
    legalEntityId: data.legalEntityId,
    // Optionnelle pour Prisma (défaut de bascule) : relue sur l'agrégat, qui la porte toujours.
    issuingApplication: invoice.toState().issuingApplication,
    buyerKind: invoice.toState().buyerKind,
    number: data.number,
    invoicePrefix: data.invoicePrefix,
    year: data.year,
    rank: data.rank,
    type: data.type,
    correctsInvoiceId: data.correctsInvoiceId ?? null,
    issuedOn: new Date(data.issuedOn),
    dueOn: dateOf(data.dueOn),
    seller: stored(data.seller),
    buyer: stored(data.buyer),
    payerCompanyId: data.payerCompanyId,
    mentions: stored(data.mentions),
    lines: stored(data.lines),
    vatBreakdown: stored(data.vatBreakdown),
    totalHtCents: data.totalHtCents,
    totalVatCents: data.totalVatCents,
    totalTtcCents: data.totalTtcCents,
    deliveryAddress: data.deliveryAddress === undefined ? null : stored(data.deliveryAddress),
    bodyVersion: data.bodyVersion,
    documentKey: data.documentKey ?? null,
    documentSha256: data.documentSha256 ?? null,
    paymentMeans: data.paymentMeans === undefined ? null : stored(data.paymentMeans),
    nothingDue: data.nothingDue ?? false,
    prepaidCents: data.prepaidCents ?? null,
    roundingCents: data.roundingCents ?? 0,
    paidOn: dateOf(data.paidOn),
    billingPeriodStart: dateOf(data.billingPeriodStart),
    billingPeriodEnd: dateOf(data.billingPeriodEnd),
    budgetCommitmentNumber: data.budgetCommitmentNumber ?? null,
    budgetCommitmentServiceCode: data.budgetCommitmentServiceCode ?? null,
    createdAt: new Date(0),
    references: references
      .map((cited) => ({
        invoiceId: data.id,
        position: cited.position,
        reference: cited.reference,
        buyerReference: cited.buyerReference ?? null,
        receivedOn: dateOf(cited.receivedOn),
        pretaxCents: cited.pretaxCents ?? null,
        despatchAdviceNumbers: Array.isArray(cited.despatchAdviceNumbers)
          ? [...cited.despatchAdviceNumbers]
          : [],
        freeDelivery: storedOrNull(cited.freeDelivery),
      }))
      .sort((a, b) => a.position - b.position),
    corrects: correctsNumber === null ? null : { number: correctsNumber },
  };
}

/** L'enregistrement des lectures nommées : la ligne, sans ce que le canal ne publie pas. */
export function recordOf(
  invoice: Invoice,
  correctsNumber: string | null = null,
  creditNoteCount = 0,
): InvoiceRecord {
  const { corrects: _corrects, createdAt: _created, references, ...row } = rowOf(invoice);
  return {
    ...row,
    correctedInvoiceNumber: correctsNumber,
    creditNoteCount,
    references: references.map(({ invoiceId: _id, ...cited }) => cited),
  };
}
