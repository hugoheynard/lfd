import { Injectable } from "@nestjs/common";

import { COMMERCIAL_INVOICE } from "../../../invoicing/channels/body/index.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import { ordersOfPayerWhere } from "./billable-order-criterion.js";
import { PayerCardOrdersAwaitingInvoiceReader } from "../domain/ports/payer-card-orders-awaiting-invoice.reader.js";

/**
 * Les commandes pro encaissées par carte (`paid`, `refunded`), non annulées,
 * rattachées au payeur par tous les chemins de `PrismaPayerOrderHistoryReader`
 * — puis celles qui n'ont pas de facture 380. Deux requêtes : `invoice_order`
 * ne déclare pas de relation vers `orders`.
 */
@Injectable()
export class PrismaPayerCardOrdersAwaitingInvoiceReader extends PayerCardOrdersAwaitingInvoiceReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async hasCardOrderAwaitingInvoice(payerCompanyId: string): Promise<boolean> {
    const orders = await this.prisma.order.findMany({
      where: {
        paymentStatus: { in: ["paid", "refunded"] },
        status: { not: "cancelled" },
        companyId: { not: null },
        AND: [
          // `NULL` : une commande d'avant la colonne, pro puisqu'elle a une société.
          { OR: [{ clientele: "pro" }, { clientele: null }] },
          ordersOfPayerWhere(payerCompanyId),
        ],
      },
      select: { id: true },
    });
    if (orders.length === 0) {
      return false;
    }
    const invoiced = await this.prisma.invoiceOrder.count({
      where: { orderId: { in: orders.map((order) => order.id) }, invoiceType: COMMERCIAL_INVOICE },
    });
    return invoiced < orders.length;
  }
}
