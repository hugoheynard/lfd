import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import type { PurchasingStatus } from "../domain/entities/supplier.js";
import { SupplierReader, type SupplierView } from "../domain/ports/supplier.reader.js";
import { toSnapshot } from "./supplier.mapper.js";

/** Adaptateur Prisma du port de lecture des fournisseurs ; le statut est dans le `where`. */
@Injectable()
export class PrismaSupplierReader extends SupplierReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async list(status: PurchasingStatus): Promise<readonly SupplierView[]> {
    const rows = await this.prisma.folieShopSupplier.findMany({
      where: { status },
      orderBy: { name: "asc" },
    });
    return rows.map(toSnapshot);
  }

  async one(id: string): Promise<SupplierView | null> {
    const row = await this.prisma.folieShopSupplier.findUnique({ where: { id } });
    return row === null ? null : toSnapshot(row);
  }
}
