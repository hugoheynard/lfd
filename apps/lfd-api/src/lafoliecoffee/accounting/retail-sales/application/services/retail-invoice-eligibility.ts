import { Injectable } from "@nestjs/common";

import type { Invoice } from "../../../../../invoicing/channels/body/index.js";
import type { BusinessError } from "../../../../../platform/shared/errors/app-error.js";
import { OrderInvoicesReader } from "../../../domain/ports/order-invoices.reader.js";
import type { RetailSale } from "../../domain/entities/retail-sale.js";
import {
  RetailInvoiceAlreadyIssuedError,
  RetailInvoiceForProOrderError,
  RetailInvoiceFullyRefundedError,
  RetailInvoiceWithoutSaleError,
} from "../../domain/errors/retail-invoice-errors.js";
import { RetailSaleOrderNotFoundError } from "../../domain/errors/retail-sale-errors.js";
import { RetailOrderReader } from "../../domain/ports/retail-order.reader.js";
import { RetailSaleRepository } from "../../domain/ports/retail-sale.repository.js";
import { whyNoRetailSale } from "../missing-retail-sale.js";

/** Où en est la facture d'une commande de particulier. */
export type RetailInvoiceStanding = { readonly orderNumber: string } & (
  | { readonly kind: "issuable"; readonly sale: RetailSale }
  | {
      readonly kind: "issued";
      readonly invoice: Invoice;
      readonly creditNotes: readonly Invoice[];
      readonly refusal: BusinessError;
    }
  | { readonly kind: "refused"; readonly refusal: BusinessError }
);

/**
 * **Cette vente peut-elle être facturée ?** — une seule règle, pour l'écran qui
 * offre le geste et pour le geste, qui la rejuge sous le verrou de la commande.
 */
@Injectable()
export class RetailInvoiceEligibility {
  constructor(
    private readonly orders: RetailOrderReader,
    private readonly sales: RetailSaleRepository,
    private readonly invoices: OrderInvoicesReader,
  ) {}

  /** @throws {RetailSaleOrderNotFoundError} */
  async of(orderId: string): Promise<RetailInvoiceStanding> {
    const order = await this.orders.orderOf(orderId);
    if (order === null) {
      throw new RetailSaleOrderNotFoundError(orderId);
    }
    const { orderNumber } = order;
    const refused = (refusal: BusinessError): RetailInvoiceStanding => ({
      kind: "refused",
      orderNumber,
      refusal,
    });
    if (order.clientele !== "public") {
      return refused(new RetailInvoiceForProOrderError(orderNumber));
    }
    const pieces = await this.invoices.ofOrder(orderId);
    const invoice = pieces.find((piece) => !piece.isCreditNote);
    if (invoice !== undefined) {
      return {
        kind: "issued",
        orderNumber,
        invoice,
        creditNotes: pieces.filter((piece) => piece.isCreditNote),
        refusal: new RetailInvoiceAlreadyIssuedError(orderNumber, invoice.number),
      };
    }
    const sale = await this.sales.load(orderId);
    if (sale === null) {
      return refused(new RetailInvoiceWithoutSaleError(orderNumber, whyNoRetailSale(order)));
    }
    return sale.remaining.ttcCents === 0
      ? refused(new RetailInvoiceFullyRefundedError(orderNumber))
      : { kind: "issuable", orderNumber, sale };
  }
}
