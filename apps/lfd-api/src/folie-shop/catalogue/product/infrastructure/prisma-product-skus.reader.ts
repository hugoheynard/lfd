import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { ProductSkusReader } from "../../channels/product-skus.reader.js";

@Injectable()
export class PrismaProductSkusReader extends ProductSkusReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async activeSkusOf(productId: string): Promise<readonly string[]> {
    const rows = await this.prisma.folieShopVariant.findMany({
      where: { productId, status: "active", product: { status: { not: "archived" } } },
      select: { sku: true },
      orderBy: { sku: "asc" },
    });
    return rows.map((row) => row.sku);
  }
}
