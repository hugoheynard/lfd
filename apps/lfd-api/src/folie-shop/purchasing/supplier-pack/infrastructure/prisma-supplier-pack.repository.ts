import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { SupplierPack } from "../domain/entities/supplier-pack.js";
import { SupplierPackRepository } from "../domain/ports/supplier-pack.repository.js";
import { toSnapshot } from "./supplier-pack.mapper.js";

/**
 * Adaptateur Prisma du port d'écriture du carton. Le contenu ne s'écrit
 * qu'une fois : les lignes déjà rangées sont laissées telles quelles (la
 * base refuse leur réécriture), et seul le statut du carton se met à jour.
 */
@Injectable()
export class PrismaSupplierPackRepository extends SupplierPackRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async load(id: string): Promise<SupplierPack | null> {
    const row = await this.prisma.folieShopSupplierPack.findUnique({
      where: { id },
      include: { lines: true },
    });
    return row === null ? null : SupplierPack.rehydrate(toSnapshot(row));
  }

  async save(pack: SupplierPack): Promise<void> {
    const { lines, ...columns } = pack.toPersistence();
    await this.prisma.folieShopSupplierPack.upsert({
      where: { id: columns.id },
      create: columns,
      update: { status: columns.status },
    });
    await this.prisma.folieShopSupplierPackLine.createMany({
      data: lines.map((line) => ({ packId: pack.id, itemRef: line.sku, pieces: line.pieces })),
      skipDuplicates: true,
    });
  }
}
