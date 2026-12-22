import { type IQueryHandler, QueryHandler } from "@nestjs/cqrs";

import { OrderNotFoundError } from "../../../../orders/domain/errors/order-errors.js";
import { OrderAccessReader } from "../../../../orders/domain/ports/order-access.reader.js";
import { OrderReader } from "../../../../orders/domain/ports/order.reader.js";
import { ensureOrderVisible } from "../../../../orders/domain/services/order-access.js";
import { ClientRetailSaleReader } from "../../domain/ports/client-retail-sale.reader.js";
import {
  RetailReceiptDocuments,
  type RetailReceiptPdf,
} from "../services/retail-receipt-documents.js";
import { GetMyRetailReceiptPdfQuery } from "./get-my-retail-receipt-pdf.query.js";

/**
 * Sert son reçu au client connecté. Deux murs : `placed_by_user_id` dans la
 * requête de la vente, puis la garde des routes voisines sur la commande.
 *
 * 🔴 Un seul 404 pour tous les cas — commande inconnue, celle d'un autre, vente
 * absente : il ne dit pas qu'un numéro existe.
 */
@QueryHandler(GetMyRetailReceiptPdfQuery)
export class GetMyRetailReceiptPdfHandler implements IQueryHandler<
  GetMyRetailReceiptPdfQuery,
  RetailReceiptPdf
> {
  constructor(
    private readonly sales: ClientRetailSaleReader,
    private readonly orders: OrderReader,
    private readonly access: OrderAccessReader,
    private readonly documents: RetailReceiptDocuments,
  ) {}

  async execute(query: GetMyRetailReceiptPdfQuery): Promise<RetailReceiptPdf> {
    const { orderId, actorUserId } = query;
    const sale = await this.sales.saleOf(orderId, actorUserId);
    const owned = sale === null ? null : await this.orders.findById(orderId);
    if (sale === null || owned === null) {
      throw new OrderNotFoundError(orderId);
    }
    const role =
      owned.companyId === null ? null : await this.access.accessToOrder(actorUserId, owned);
    ensureOrderVisible(owned, actorUserId, role, orderId);
    return this.documents.pdfOf(sale, owned);
  }
}
