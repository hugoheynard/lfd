import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { OrderRetailSaleReader } from "../../../orders/domain/ports/order-retail-sale.reader.js";

/** La comptabilité répond à l'écrivain du solde : cette commande a-t-elle sa vente ? */
@Injectable()
export class PrismaOrderRetailSaleReader extends OrderRetailSaleReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async hasRetailSale(orderId: string): Promise<boolean> {
    return (await this.prisma.retailSale.count({ where: { orderId } })) > 0;
  }
}
