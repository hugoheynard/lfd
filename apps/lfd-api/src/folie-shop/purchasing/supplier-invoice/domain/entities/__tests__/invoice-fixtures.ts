import { declaredSupplier } from "../../../../supplier/domain/entities/__tests__/supplier-fixtures.js";
import type { InvoiceFigures } from "../../services/invoice-figures.js";
import type { InvoiceableItem } from "../invoice-line.js";
import { SupplierInvoice } from "../supplier-invoice.js";

/** Le jour que les fixtures appellent aujourd'hui. */
export const TODAY = "2000-03-01";
export const AT = new Date(0);

export const invoiceItem = (item: Partial<InvoiceableItem> = {}): InvoiceableItem => ({
  orderItemId: "i1",
  orderId: "o1",
  orderReference: "PO-2000-0001",
  orderStatus: "placed",
  placed: true,
  supplierId: "sup-1",
  currencyCode: "USD",
  sku: "SKU-A",
  ordered: 10,
  unitPriceMinor: 450,
  enRoute: 0,
  ...item,
});

/** Dix pièces commandées à 4,50 $, reçues par ces réceptions. */
export const figuresOf = (
  receipts: readonly (readonly [string, number])[] = [["r1", 10]],
  item: Partial<InvoiceableItem> = {},
  invoicedBefore = 0,
): InvoiceFigures => ({
  item: invoiceItem(item),
  receipts: receipts.map(([receiptId, pieces]) => ({ receiptId, pieces })),
  invoicedBefore,
});

export const byItem = (
  ...figures: readonly InvoiceFigures[]
): ReadonlyMap<string, InvoiceFigures> =>
  new Map(figures.map((own) => [own.item.orderItemId, own]));

export function draftInvoice(): SupplierInvoice {
  return SupplierInvoice.draft({
    id: "inv-1",
    supplier: declaredSupplier("sup-1"),
    number: "NB-001",
    issuedOn: TODAY,
    currencyCode: "USD",
    today: TODAY,
    draftedAt: AT,
  });
}
