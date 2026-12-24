import type { ProductSearchHit } from "@lfd/backoffice-contracts";
import { Injectable } from "@nestjs/common";

import { Prisma } from "../../../platform/database/client/client.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import { ProductFinder } from "../domain/ports/product-finder.js";

const ACCENTED = "àâäáãåçéèêëíìîïñóòôöõúùûüýÿ";
const PLAIN = "aaaaaaceeeeiiiinooooouuuuyy";

/**
 * Les articles du catalogue, retirés compris, et les SKU vendus qui n'y sont
 * plus. `strpos` et non `ILIKE` : un `_` tapé reste un `_`.
 */
@Injectable()
export class PrismaProductFinder extends ProductFinder {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async search(words: readonly string[], limit: number): Promise<readonly ProductSearchHit[]> {
    if (words.length === 0) {
      return [];
    }
    const text = Prisma.sql`translate(lower("p"."name" || ' ' || "p"."sku"), ${ACCENTED}, ${PLAIN})`;
    const matches = words.map((word) => Prisma.sql`strpos(${text}, ${word}) > 0`);
    return this.prisma.$queryRaw<ProductSearchHit[]>(Prisma.sql`
      SELECT "p"."sku", "p"."name", "p"."served"
      FROM (
        SELECT "ci"."sku", "ci"."name", "ci"."withdrawn_at" IS NULL AS "served"
        FROM "catalog_items" "ci"
        UNION ALL
        (SELECT DISTINCT ON ("l"."sku") "l"."sku", "l"."product_name_snapshot", FALSE
        FROM "order_lines" "l"
        JOIN "orders" "o" ON "o"."id" = "l"."order_id"
        WHERE NOT EXISTS (SELECT 1 FROM "catalog_items" "k" WHERE "k"."sku" = "l"."sku")
        ORDER BY "l"."sku", "o"."created_at" DESC)
      ) "p"
      WHERE ${Prisma.join(matches, " AND ")}
      ORDER BY "p"."served" DESC, lower("p"."name"), "p"."sku"
      LIMIT ${limit}`);
  }
}
