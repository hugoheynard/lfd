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
 * `plan-bloc-invoicing.md` § 5.1) : une ligne par bon, au rang de son
 * `invoice_order`, que le rendu lit. `invoice_order` garde le lien métier —
 * l'identifiant de la commande — et rien d'autre n'y est relu.
 */

/** Un jour local écrit à minuit UTC : la colonne est un DATE, sans fuseau. */
function dayColumn(day: string): Date {
  return new Date(`${day}T00:00:00.000Z`);
}

function dayOf(column: Date): string {
  return column.toISOString().slice(0, 10);
}

/** Bons de l'agrégat → lignes `invoice_reference`, au même rang que leur `invoice_order`. */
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

/** Ce que la relecture lit d'un bon : son rang et sa commande. */
interface InvoiceOrderLink {
  readonly orderId: string;
  readonly position: number;
}

/** Ce que la relecture lit d'une pièce citée. */
interface InvoiceReferenceRow {
  readonly position: number;
  readonly reference: string;
  readonly buyerReference: string | null;
  readonly receivedOn: Date | null;
  readonly pretaxCents: number | null;
  readonly despatchAdviceNumbers: readonly string[];
  readonly freeDelivery: Prisma.JsonValue | null;
}

/**
 * Pièces citées + bons → les bons de l'agrégat, par rang. Chaque bon a sa
 * pièce au même rang (recopie et déclencheur de transition de la migration
 * `20261203120000_les_pieces_citees_de_la_facture`) : un écart est une
 * facture illisible, jamais une pièce citée devinée.
 *
 * @throws {UnreadableInvoiceError} un bon sans pièce citée, ou l'inverse.
 */
export function citedOrdersOf(
  invoiceId: string,
  orders: readonly InvoiceOrderLink[],
  references: readonly InvoiceReferenceRow[],
): InvoiceOrderReference[] {
  const orderIdAt = new Map(orders.map((order) => [order.position, order.orderId]));
  if (references.length !== orders.length) {
    throw new UnreadableInvoiceError(invoiceId, "pièces citées et bons en nombre différent");
  }
  return references.map((cited) => {
    const orderId = orderIdAt.get(cited.position);
    if (orderId === undefined) {
      throw new UnreadableInvoiceError(invoiceId, `pièce citée sans bon au rang ${cited.position}`);
    }
    return citedOrderOf(invoiceId, orderId, cited);
  });
}

function citedOrderOf(
  invoiceId: string,
  orderId: string,
  cited: InvoiceReferenceRow,
): InvoiceOrderReference {
  return {
    orderId,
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

function freeDeliveryOf(invoiceId: string, column: Prisma.JsonValue): InvoiceFreeDelivery {
  const parsed = invoiceFreeDeliveryColumnSchema.safeParse(column);
  if (!parsed.success) {
    throw new UnreadableInvoiceError(
      invoiceId,
      "colonne invoice_reference.free_delivery hors schéma",
    );
  }
  return invoiceFreeDeliveryOfColumn(parsed.data);
}
