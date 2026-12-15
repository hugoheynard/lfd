import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { CreditNumberHolders } from "../domain/ports/credit-number-holders.js";

@Injectable()
export class PrismaCreditNumberHolders extends CreditNumberHolders {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async isTaken(supplierId: string, number: string): Promise<boolean> {
    const held = await this.prisma.folieShopSupplierCredit.count({
      where: { supplierId, number: { equals: number, mode: "insensitive" } },
    });
    return held > 0;
  }
}
