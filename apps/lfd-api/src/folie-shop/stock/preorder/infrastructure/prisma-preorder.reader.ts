import { Injectable } from "@nestjs/common";

import type { Prisma } from "../../../../platform/database/client/client.js";
import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { Clock } from "../../../../platform/time/clock.js";
import { compareCodes } from "../../ledger/domain/services/stock-posting.js";
import {
  PreorderReader,
  type OpenPreorderQuota,
  type PreorderPlacesLeft,
} from "../domain/ports/preorder.reader.js";

/** Une requête par lecture. */
@Injectable()
export class PrismaPreorderReader extends PreorderReader {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
  ) {
    super();
  }

  async placesLeft(skus: readonly string[]): Promise<readonly PreorderPlacesLeft[]> {
    return (await this.open(skus)).map(({ locationId, sku, cap, waiting }) => ({
      ...{ locationId, sku },
      left: cap - waiting.reduce((sum, { pieces }) => sum + pieces, 0),
    }));
  }

  async open(skus?: readonly string[]): Promise<readonly OpenPreorderQuota[]> {
    const rows = await this.prisma.folieShopStockPreorderQuota.findMany({
      where: { cap: { gt: 0 }, ...(skus === undefined ? {} : { itemRef: { in: [...skus] } }) },
      include: {
        location: { select: { name: true, hostedIn: { select: { id: true, name: true } } } },
        preorders: {
          where: aliveAt(this.clock.now()),
          orderBy: [{ placedAt: "asc" }, { id: "asc" }],
        },
      },
    });
    return rows
      .map(({ locationId, itemRef, cap, location, preorders }) => ({
        ...{ locationId, sku: itemRef, cap, locationName: location.name },
        warehouseId: location.hostedIn?.id ?? locationId,
        warehouseName: location.hostedIn?.name ?? location.name,
        waiting: preorders.map(({ orderLineRef, quantity, served }) => ({
          ...{ orderLineRef, pieces: quantity - served },
        })),
      }))
      .sort((a, b) => compareCodes(a.sku, b.sku) || compareCodes(a.locationId, b.locationId));
  }

  async due(
    now: Date,
    limit: number,
  ): Promise<readonly { readonly locationId: string; readonly sku: string }[]> {
    const rows = await this.prisma.folieShopStockPreorder.findMany({
      where: { state: "live", expiresAt: { lte: now } },
      distinct: ["locationId", "itemRef"],
      orderBy: [{ itemRef: "asc" }, { locationId: "asc" }],
      take: limit,
      select: { locationId: true, itemRef: true },
    });
    return rows.map(({ locationId, itemRef }) => ({ locationId, sku: itemRef }));
  }
}

function aliveAt(now: Date): Prisma.FolieShopStockPreorderWhereInput {
  return { state: "live", OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] };
}
