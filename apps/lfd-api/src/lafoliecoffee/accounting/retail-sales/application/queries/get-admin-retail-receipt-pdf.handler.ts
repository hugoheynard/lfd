import { type IQueryHandler, QueryHandler } from "@nestjs/cqrs";

import { OrderNotFoundError } from "../../../../orders/domain/errors/order-errors.js";
import { OrderReader } from "../../../../orders/domain/ports/order.reader.js";
import { RetailReceiptWithoutSaleError } from "../../domain/errors/retail-receipt-errors.js";
import { RetailOrderReader } from "../../domain/ports/retail-order.reader.js";
import { RetailSaleRepository } from "../../domain/ports/retail-sale.repository.js";
import { retailOrderStanding } from "../../domain/services/retail-order.js";
import {
  RetailReceiptDocuments,
  type RetailReceiptPdf,
} from "../services/retail-receipt-documents.js";
import { GetAdminRetailReceiptPdfQuery } from "./get-admin-retail-receipt-pdf.query.js";

/** Payée et livrée, sans vente : la comptabilité sait pourquoi, et peut la reprendre. */
const SEE_ACCOUNTING =
  "Voir « Ventes aux particuliers » dans Finance › Récap des factures : si elle y est à reprendre, la raison y est écrite ; sinon, elle a été passée avant la date de départ, ou remboursée en totalité.";

/** Sert à l'équipe le reçu que le client télécharge ; `@AdminSurface` a déjà décidé. */
@QueryHandler(GetAdminRetailReceiptPdfQuery)
export class GetAdminRetailReceiptPdfHandler implements IQueryHandler<
  GetAdminRetailReceiptPdfQuery,
  RetailReceiptPdf
> {
  constructor(
    private readonly sales: RetailSaleRepository,
    private readonly orders: OrderReader,
    private readonly retailOrders: RetailOrderReader,
    private readonly documents: RetailReceiptDocuments,
  ) {}

  async execute({ orderId }: GetAdminRetailReceiptPdfQuery): Promise<RetailReceiptPdf> {
    const sale = await this.sales.load(orderId);
    if (sale === null) {
      throw await this.withoutSale(orderId);
    }
    const owned = await this.orders.findById(orderId);
    if (owned === null) {
      throw new OrderNotFoundError(orderId);
    }
    return this.documents.pdfOf(sale, owned);
  }

  /** La raison, par la règle même qui enregistre la vente. */
  private async withoutSale(orderId: string): Promise<Error> {
    const order = await this.retailOrders.orderOf(orderId);
    if (order === null) {
      return new OrderNotFoundError(orderId);
    }
    const standing = retailOrderStanding(order);
    return new RetailReceiptWithoutSaleError(
      order.orderNumber,
      standing.kind === "settled" ? SEE_ACCOUNTING : standing.message,
    );
  }
}
