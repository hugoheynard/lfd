import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { SupplierNameHolders } from "../domain/ports/supplier-name-holders.js";

/** La même condition que l'unicité partielle `supplier_active_name` : en service, sans égard à la casse. */
@Injectable()
export class PrismaSupplierNameHolders extends SupplierNameHolders {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async activeHolderOf(name: string): Promise<string | null> {
    const row = await this.prisma.folieShopSupplier.findFirst({
      where: { status: "active", name: { equals: name, mode: "insensitive" } },
      select: { id: true },
    });
    return row?.id ?? null;
  }
}
