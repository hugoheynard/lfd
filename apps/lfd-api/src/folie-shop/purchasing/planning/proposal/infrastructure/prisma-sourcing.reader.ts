import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../../platform/database/prisma.service.js";
import {
  SourcingReader,
  type LastOrderPlace,
  type PackOffer,
} from "../domain/ports/sourcing.reader.js";

interface LastOrderRow {
  readonly item_ref: string;
  readonly supplier_id: string;
  readonly warehouse_id: string;
}

@Injectable()
export class PrismaSourcingReader extends SourcingReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async lastOrdersOf(skus: readonly string[]): Promise<ReadonlyMap<string, LastOrderPlace>> {
    if (skus.length === 0) {
      return new Map();
    }
    const rows = await this.prisma.$queryRaw<LastOrderRow[]>`
      SELECT DISTINCT ON (i."item_ref") i."item_ref", o."supplier_id",
             o."destination_location_id" AS "warehouse_id"
      FROM "folie_shop"."purchase_order_item" i
      JOIN "folie_shop"."purchase_order_line" l ON l."id" = i."line_id"
      JOIN "folie_shop"."purchase_order" o ON o."id" = l."order_id" AND o."status" IN ('placed', 'closed')
      JOIN "folie_shop"."supplier" s ON s."id" = o."supplier_id" AND s."status" = 'active'
      WHERE i."item_ref" = ANY(${[...skus]}::text[])
      ORDER BY i."item_ref", o."placed_at" DESC, o."reference" DESC`;
    return new Map(
      rows.map((row) => [
        row.item_ref,
        { supplierId: row.supplier_id, warehouseId: row.warehouse_id },
      ]),
    );
  }

  async packsWith(skus: readonly string[]): Promise<readonly PackOffer[]> {
    if (skus.length === 0) {
      return [];
    }
    const rows = await this.prisma.folieShopSupplierPack.findMany({
      where: {
        status: "active",
        supplier: { status: "active" },
        lines: { some: { itemRef: { in: [...skus] } } },
      },
      include: { lines: { orderBy: { itemRef: "asc" } } },
      orderBy: [{ reference: "asc" }, { id: "asc" }],
    });
    return rows.map(({ id, supplierId, reference, lines }) => ({
      ...{ packId: id, supplierId, reference },
      lines: lines.map(({ itemRef, pieces }) => ({ sku: itemRef, pieces })),
    }));
  }
}
