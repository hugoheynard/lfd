import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import type { ClientOrderReceiptReader } from "../../../orders/domain/ports/client-order-receipt.reader.js";
import type { RetailSale } from "../domain/entities/retail-sale.js";
import { ClientRetailSaleReader } from "../domain/ports/client-retail-sale.reader.js";
import { RETAIL_SALE_INCLUDE, retailSaleOf } from "./retail-sale.mapper.js";

/**
 * Le mur est dans la requête : `placed_by_user_id`, sur la commande d'un
 * particulier. Le détail de la commande et le téléchargement du reçu répondent
 * d'ici : l'un ne promet pas ce que l'autre refuse.
 */
@Injectable()
export class PrismaClientRetailSaleReader
  extends ClientRetailSaleReader
  implements ClientOrderReceiptReader
{
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async saleOf(orderId: string, userId: string): Promise<RetailSale | null> {
    const row = await this.prisma.retailSale.findFirst({
      where: { orderId, order: { placedByUserId: userId, clientele: "public" } },
      include: RETAIL_SALE_INCLUDE,
    });
    return row === null ? null : retailSaleOf(row);
  }

  async availableTo(orderId: string, userId: string): Promise<boolean | null> {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, placedByUserId: userId, clientele: "public" },
      select: { retailSale: { select: { id: true } } },
    });
    return order === null ? null : order.retailSale !== null;
  }
}
