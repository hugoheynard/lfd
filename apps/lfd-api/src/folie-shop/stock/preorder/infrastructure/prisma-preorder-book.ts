import { Injectable } from "@nestjs/common";

import type { FolieShopStockPreorder } from "../../../../platform/database/client/client.js";
import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { PreorderQuota } from "../domain/entities/preorder-quota.js";
import { Preorder } from "../domain/entities/preorder.js";
import { PreorderBook } from "../domain/ports/preorder-book.js";

/**
 * Le `FOR UPDATE` du contingent range tout ce qui le touche ; le `CHECK`
 * `cap >= reserved` tient la même règle en dernier.
 */
@Injectable()
export class PrismaPreorderBook extends PreorderBook {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async hold(locationId: string, sku: string): Promise<PreorderQuota | null> {
    const [row] = await this.prisma.$queryRaw<{ cap: number; reserved: number }[]>`
      SELECT "cap", "reserved" FROM "folie_shop"."stock_preorder_quota"
      WHERE "location_id" = ${locationId} AND "item_ref" = ${sku} FOR UPDATE`;
    return row === undefined ? null : PreorderQuota.rehydrate({ locationId, sku, ...row });
  }

  async save(quota: PreorderQuota): Promise<void> {
    const { locationId, sku: itemRef, cap, reserved } = quota.toPersistence();
    await this.prisma.folieShopStockPreorderQuota.upsert({
      where: { locationId_itemRef: { locationId, itemRef } },
      create: { locationId, itemRef, cap, reserved },
      update: { cap, reserved },
    });
  }

  async waitingAt(locationId: string, sku: string): Promise<readonly Preorder[]> {
    const rows = await this.prisma.folieShopStockPreorder.findMany({
      where: { locationId, itemRef: sku, state: "live" },
      orderBy: [{ placedAt: "asc" }, { id: "asc" }],
    });
    return rows.map(toDomain);
  }

  async waitingFor(orderLineRef: string): Promise<Preorder | null> {
    const row = await this.prisma.folieShopStockPreorder.findFirst({
      where: { orderLineRef, state: "live" },
    });
    return row === null ? null : toDomain(row);
  }

  async add(preorder: Preorder): Promise<void> {
    const { sku, ...columns } = preorder.toPersistence();
    await this.prisma.folieShopStockPreorder.create({ data: { ...columns, itemRef: sku } });
  }

  async update(preorder: Preorder): Promise<void> {
    const { id, served, state, endedAt } = preorder.toPersistence();
    await this.prisma.folieShopStockPreorder.update({
      where: { id },
      data: { served, state, endedAt },
    });
  }
}

function toDomain({ itemRef, ...row }: FolieShopStockPreorder): Preorder {
  return Preorder.rehydrate({ ...row, sku: itemRef });
}
