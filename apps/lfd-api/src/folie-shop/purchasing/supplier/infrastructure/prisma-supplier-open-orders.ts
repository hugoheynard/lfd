import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { SupplierOpenOrders } from "../domain/ports/supplier-open-orders.js";

/** Les commandes en brouillon ou passées du fournisseur, lues sur la table des achats. */
@Injectable()
export class PrismaSupplierOpenOrders extends SupplierOpenOrders {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async referencesOf(supplierId: string): Promise<readonly string[]> {
    const rows = await this.prisma.folieShopPurchaseOrder.findMany({
      where: { supplierId, status: { in: ["draft", "placed"] } },
      select: { reference: true },
      orderBy: { reference: "asc" },
    });
    return rows.map((row) => row.reference);
  }
}
