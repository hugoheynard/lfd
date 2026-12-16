import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { WriteOff } from "../domain/entities/write-off.js";
import { WriteOffRepository } from "../domain/ports/write-off.repository.js";
import { toSnapshot, WRITE_OFF_PARTS } from "./write-off.mapper.js";

/** Adaptateur Prisma : ses lignes s'écrivent une fois, seule la décision s'ajoute. */
@Injectable()
export class PrismaWriteOffRepository extends WriteOffRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async load(id: string): Promise<WriteOff | null> {
    await this.prisma
      .$queryRaw`SELECT "id" FROM "folie_shop"."stock_write_off" WHERE "id" = ${id} FOR UPDATE`;
    const row = await this.prisma.folieShopStockWriteOff.findUnique({
      where: { id },
      include: WRITE_OFF_PARTS,
    });
    return row === null ? null : WriteOff.rehydrate(toSnapshot(row));
  }

  async save(writeOff: WriteOff): Promise<void> {
    const { lines, ...columns } = writeOff.toPersistence();
    const { status, postedAt, approvedBy, rejectedAt, rejectedBy, rejectionReason } = columns;
    const known = await this.prisma.folieShopStockWriteOff.count({ where: { id: columns.id } });
    if (known > 0) {
      await this.prisma.folieShopStockWriteOff.update({
        where: { id: columns.id },
        data: { status, postedAt, approvedBy, rejectedAt, rejectedBy, rejectionReason },
      });
      return;
    }
    await this.prisma.folieShopStockWriteOff.create({ data: columns });
    await this.prisma.folieShopStockWriteOffLine.createMany({
      data: lines.map(({ sku, ...line }) => ({ ...line, writeOffId: columns.id, itemRef: sku })),
    });
  }
}
