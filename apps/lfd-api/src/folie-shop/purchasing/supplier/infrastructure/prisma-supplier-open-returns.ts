import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { SupplierOpenReturns } from "../domain/ports/supplier-open-returns.js";

/** Les retours en brouillon ou expédiés du fournisseur, lus sur la table des achats. */
@Injectable()
export class PrismaSupplierOpenReturns extends SupplierOpenReturns {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async referencesOf(supplierId: string): Promise<readonly string[]> {
    const rows = await this.prisma.folieShopSupplierReturn.findMany({
      where: { supplierId, status: { in: ["draft", "shipped"] } },
      select: { reference: true },
      orderBy: { reference: "asc" },
    });
    return rows.map((row) => row.reference);
  }
}
