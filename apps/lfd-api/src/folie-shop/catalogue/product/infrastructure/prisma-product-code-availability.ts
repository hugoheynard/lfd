import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { ProductCodeAvailability } from "../domain/ports/product-code-availability.js";

/** Une racine de SKU est prise dès qu'un produit la porte, supprimés compris. */
@Injectable()
export class PrismaProductCodeAvailability extends ProductCodeAvailability {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async isTaken(code: string): Promise<boolean> {
    const row = await this.prisma.folieShopProduct.findUnique({
      where: { code },
      select: { id: true },
    });
    return row !== null;
  }
}
