import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { SupplierOpenInvoices } from "../domain/ports/supplier-open-invoices.js";

/** Les factures en brouillon du fournisseur, lues sur la table des achats. */
@Injectable()
export class PrismaSupplierOpenInvoices extends SupplierOpenInvoices {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async numbersOf(supplierId: string): Promise<readonly string[]> {
    const rows = await this.prisma.folieShopSupplierInvoice.findMany({
      where: { supplierId, status: "draft" },
      select: { number: true },
      orderBy: { number: "asc" },
    });
    return rows.map((row) => row.number);
  }
}
