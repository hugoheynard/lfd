import { Injectable } from "@nestjs/common";

import type {
  FolieShopStockKitOrder as OrderRow,
  FolieShopStockKitOrderLine as LineRow,
  Prisma,
} from "../../../../platform/database/client/client.js";
import { PrismaService } from "../../../../platform/database/prisma.service.js";
import type { KitOrder } from "../domain/entities/kit-order.js";
import { KitOrderReader, type KitOrderDetail } from "../domain/ports/kit-order.reader.js";
import { KitOrderRepository } from "../domain/ports/kit-order.repository.js";

const PARTS = {
  lines: { orderBy: { itemRef: "asc" } },
  location: { select: { id: true, name: true } },
} satisfies Prisma.FolieShopStockKitOrderInclude;

/** L'assemblage s'écrit une fois. */
@Injectable()
export class PrismaKitOrderRepository extends KitOrderRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async add(order: KitOrder): Promise<void> {
    const { lines, kitSku, ...columns } = order.toPersistence();
    await this.prisma.folieShopStockKitOrder.create({ data: { ...columns, kitRef: kitSku } });
    await this.prisma.folieShopStockKitOrderLine.createMany({
      data: lines.map(({ sku, quantity }) => ({ orderId: columns.id, itemRef: sku, quantity })),
    });
  }
}

@Injectable()
export class PrismaKitOrderReader extends KitOrderReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async list(limit: number): Promise<readonly KitOrderDetail[]> {
    const rows = await this.prisma.folieShopStockKitOrder.findMany({
      include: PARTS,
      orderBy: [{ performedAt: "desc" }, { id: "desc" }],
      take: limit,
    });
    return rows.map(detailOf);
  }

  async one(id: string): Promise<KitOrderDetail | null> {
    const row = await this.prisma.folieShopStockKitOrder.findUnique({
      where: { id },
      include: PARTS,
    });
    return row === null ? null : detailOf(row);
  }
}

function detailOf({
  kitRef,
  lines,
  locationId: _locationId,
  ...row
}: OrderRow &
  Pick<KitOrderDetail, "location"> & {
    readonly lines: readonly LineRow[];
  }): KitOrderDetail {
  return {
    ...row,
    kitSku: kitRef,
    lines: lines.map(({ itemRef, quantity }) => ({ sku: itemRef, quantity })),
  };
}
