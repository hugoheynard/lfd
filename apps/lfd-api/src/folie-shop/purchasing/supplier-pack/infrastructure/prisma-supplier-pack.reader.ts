import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import type { PurchasingStatus } from "../../supplier/domain/entities/supplier.js";
import { SupplierPackReader, type SupplierPackView } from "../domain/ports/supplier-pack.reader.js";
import { toSnapshot } from "./supplier-pack.mapper.js";

/** Adaptateur Prisma du port de lecture des cartons ; fournisseur et statut sont dans le `where`. */
@Injectable()
export class PrismaSupplierPackReader extends SupplierPackReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async list(supplierId: string, status: PurchasingStatus): Promise<readonly SupplierPackView[]> {
    const rows = await this.prisma.folieShopSupplierPack.findMany({
      where: { supplierId, status },
      include: { lines: true },
      orderBy: { reference: "asc" },
    });
    return rows.map(toSnapshot);
  }

  async one(id: string): Promise<SupplierPackView | null> {
    const row = await this.prisma.folieShopSupplierPack.findUnique({
      where: { id },
      include: { lines: true },
    });
    return row === null ? null : toSnapshot(row);
  }
}
