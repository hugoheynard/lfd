import { UlidSequence } from "../../commands/__tests__/collection-doubles.js";
import {
  FixedSellerSource,
  memoryInvoices,
  memoryReadiness,
  requestOf,
  type MemoryIssuancePorts as ChannelIssuancePorts,
} from "../../../../../invoicing/channels/__tests__/invoices-doubles.js";
import { OrderInvoiceRequests } from "../order-invoice-requests.js";
import type { Invoice } from "../../../../../invoicing/channels/body/index.js";
import {
  InvoiceOrderIdsReader,
  InvoiceOrderLinks,
} from "../../../domain/ports/invoice-order-links.js";
import type { CitedOrder } from "../../../domain/services/guarded-order-references.js";

export { FixedSellerSource, requestOf };

/** Les commandes de chaque pièce des specs, par rang — l'`invoice_order` en mémoire. */
const LINKED = new WeakMap<Invoice, readonly string[]>();
const LINKED_BY_ID = new Map<string, readonly string[]>();

/** Range les commandes d'une pièce construite à la main par une spec. */
export function linkOrders(invoice: Invoice, orderIds: readonly string[]): Invoice {
  LINKED.set(invoice, [...orderIds]);
  LINKED_BY_ID.set(invoice.id, [...orderIds]);
  return invoice;
}

/** Les commandes d'une pièce, par rang ; aucune si personne ne les a rangées. */
export function linkedOrderIds(invoice: Invoice | undefined): readonly string[] {
  return invoice === undefined ? [] : (LINKED.get(invoice) ?? []);
}

/** `invoice_order` en mémoire, écrit par la porte des demandes. */
export class MemoryInvoiceOrderLinks extends InvoiceOrderLinks {
  link(invoice: Invoice, cited: readonly CitedOrder[]): Promise<void> {
    linkOrders(
      invoice,
      cited.map((order) => order.orderId),
    );
    return Promise.resolve();
  }
}

/** Les commandes des pièces que les specs ont rangées (`linkOrders`, la porte des demandes). */
export class MemoryInvoiceOrderIds extends InvoiceOrderIdsReader {
  orderIdsOf(invoiceIds: readonly string[]): Promise<ReadonlyMap<string, readonly string[]>> {
    return Promise.resolve(
      new Map(
        invoiceIds.flatMap((id) => {
          const linked = LINKED_BY_ID.get(id);
          return linked === undefined ? [] : [[id, linked] as const];
        }),
      ),
    );
  }
}

/** Ce que l'émetteur des specs reçoit ; le vendeur, les liens et les identifiants sont ceux des doubles. */
export type MemoryIssuancePorts = Omit<ChannelIssuancePorts, "ids">;

/** La porte des demandes des specs : l'émetteur réel, sur des doubles, au vendeur des fixtures. */
export function memoryRequests(ports: MemoryIssuancePorts): OrderInvoiceRequests {
  return new OrderInvoiceRequests(
    memoryInvoices({ ...ports, ids: new UlidSequence() }),
    new MemoryInvoiceOrderLinks(),
    memoryReadiness(ports.sellers),
  );
}
