import type { Prisma } from "../../../platform/database/client/client.js";
import type {
  InvoiceFreeDelivery,
  InvoiceOrderReference,
} from "../domain/entities/invoice.types.js";
import { UnreadableInvoiceError } from "../domain/errors/invoice-errors.js";
import {
  invoiceFreeDeliveryColumn,
  invoiceFreeDeliveryColumnSchema,
  invoiceFreeDeliveryOfColumn,
} from "./invoice-free-delivery.columns.js";

/**
 * **Les pièces citées d'une facture** (`invoice_reference`, plan
 * `plan-bloc-invoicing.md` § 5.1) : une ligne par pièce citée, que le rendu
 * lit. `invoice_order`, écrit par l'application au même rang, garde le lien
 * métier — l'identifiant de la commande — et la facture ne le relit pas.
 */

/** Un jour local écrit à minuit UTC : la colonne est un DATE, sans fuseau. */
function dayColumn(day: string): Date {
  return new Date(`${day}T00:00:00.000Z`);
}

function dayOf(column: Date): string {
  return column.toISOString().slice(0, 10);
}

/** Pièces citées de l'agrégat → lignes `invoice_reference`, par rang. */
export function invoiceReferenceCreates(
  orders: readonly InvoiceOrderReference[],
): Prisma.InvoiceReferenceCreateWithoutInvoiceInput[] {
  return orders.map((order, position) => ({
    position,
    reference: order.reference,
    buyerReference: order.externalOrderNumber ?? null,
    receivedOn: order.receivedOn === null ? null : dayColumn(order.receivedOn),
    pretaxCents: order.pretaxCents ?? null,
    despatchAdviceNumbers: [...(order.deliveryNoteNumbers ?? [])],
    freeDelivery: invoiceFreeDeliveryColumn(order.freeDelivery),
  }));
}

/** Ce que la relecture lit d'une pièce citée. */
export interface InvoiceReferenceRow {
  readonly position: number;
  readonly reference: string;
  readonly buyerReference: string | null;
  readonly receivedOn: Date | null;
  readonly pretaxCents: number | null;
  readonly despatchAdviceNumbers: readonly string[];
  readonly freeDelivery: unknown;
}

/** Pièces citées → les pièces citées de l'agrégat, par rang. */
export function citedOrdersOf(
  invoiceId: string,
  references: readonly InvoiceReferenceRow[],
): InvoiceOrderReference[] {
  return [...references]
    .sort((left, right) => left.position - right.position)
    .map((cited) => citedOrderOf(invoiceId, cited));
}

function citedOrderOf(invoiceId: string, cited: InvoiceReferenceRow): InvoiceOrderReference {
  return {
    reference: cited.reference,
    receivedOn: cited.receivedOn === null ? null : dayOf(cited.receivedOn),
    // Vide sur une pièce d'avant E6c2 : la ligne de référence ne cite alors aucun BL.
    ...(cited.despatchAdviceNumbers.length === 0
      ? {}
      : { deliveryNoteNumbers: [...cited.despatchAdviceNumbers] }),
    // NULL sur une pièce sans livraison offerte, ou émise avant : elle n'en dit rien.
    ...(cited.freeDelivery === null
      ? {}
      : { freeDelivery: freeDeliveryOf(invoiceId, cited.freeDelivery) }),
    ...(cited.buyerReference === null ? {} : { externalOrderNumber: cited.buyerReference }),
    ...(cited.pretaxCents === null ? {} : { pretaxCents: cited.pretaxCents }),
  };
}

function freeDeliveryOf(invoiceId: string, column: unknown): InvoiceFreeDelivery {
  const parsed = invoiceFreeDeliveryColumnSchema.safeParse(column);
  if (!parsed.success) {
    throw new UnreadableInvoiceError(
      invoiceId,
      "colonne invoice_reference.free_delivery hors schéma",
    );
  }
  return invoiceFreeDeliveryOfColumn(parsed.data);
}
