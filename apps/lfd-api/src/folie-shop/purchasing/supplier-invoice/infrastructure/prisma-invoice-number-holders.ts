import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { InvoiceNumberHolders } from "../domain/ports/invoice-number-holders.js";

@Injectable()
export class PrismaInvoiceNumberHolders extends InvoiceNumberHolders {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async holderOf(supplierId: string, number: string): Promise<string | null> {
    const row = await this.prisma.folieShopSupplierInvoice.findFirst({
      where: {
        supplierId,
        number: { equals: number, mode: "insensitive" },
        status: { in: ["draft", "validated"] },
      },
      select: { id: true },
    });
    return row?.id ?? null;
  }
}
