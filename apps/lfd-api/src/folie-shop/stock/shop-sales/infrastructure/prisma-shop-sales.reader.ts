import { Injectable } from "@nestjs/common";

import type {
  FolieShopStockShopSales as SalesRow,
  FolieShopStockShopSalesComponent as ComponentRow,
  FolieShopStockShopSalesLine as LineRow,
} from "../../../../platform/database/client/client.js";
import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { ShopSalesReader, type ShopSalesDetail } from "../domain/ports/shop-sales.reader.js";
import type { SoldPieces } from "../domain/services/sold-pieces.js";

const PARTS = {
  location: { select: { id: true, name: true } },
  lines: {
    orderBy: { itemRef: "asc" },
    include: { components: { orderBy: { itemRef: "asc" } } },
  },
} as const;

type SalesWithParts = SalesRow & {
  readonly location: ShopSalesDetail["shop"];
  readonly lines: readonly (LineRow & { readonly components: readonly ComponentRow[] })[];
};

@Injectable()
export class PrismaShopSalesReader extends ShopSalesReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async list(shopId: string | null, limit: number): Promise<readonly ShopSalesDetail[]> {
    const rows = await this.prisma.folieShopStockShopSales.findMany({
      ...(shopId === null ? {} : { where: { locationId: shopId } }),
      include: PARTS,
      orderBy: [{ soldOn: "desc" }, { recordedAt: "desc" }],
      take: limit,
    });
    return rows.map(detailOf);
  }

  async one(id: string): Promise<ShopSalesDetail | null> {
    const row = await this.prisma.folieShopStockShopSales.findUnique({
      where: { id },
      include: PARTS,
    });
    return row === null ? null : detailOf(row);
  }
}

function detailOf({ location, lines, soldOn, ...row }: SalesWithParts): ShopSalesDetail {
  return {
    id: row.id,
    shop: location,
    soldOn: soldOn.toISOString().slice(0, 10),
    supplement: row.supplement,
    recordedBy: row.recordedBy,
    recordedAt: row.recordedAt,
    releasedHolders: row.releasedHolders,
    lines: lines.map(({ components, ...line }) => ({
      ...piecesOf(line),
      components: components.map(piecesOf),
    })),
  };
}

function piecesOf({ itemRef, quantity, posted, missing }: LineRow | ComponentRow): SoldPieces {
  return { sku: itemRef, quantity, posted, missing };
}
