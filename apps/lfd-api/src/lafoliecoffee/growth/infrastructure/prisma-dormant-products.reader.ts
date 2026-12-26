import { BUSINESS_TIME_ZONE } from "@lfd/contracts";
import { Injectable } from "@nestjs/common";

import { Prisma } from "../../../platform/database/client/client.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import type { ServedProductTally } from "../domain/dormant/dormant-products.js";
import { DormantProductsReader } from "../domain/ports/dormant-products.reader.js";
import { LOCAL_PLACED_AT } from "./made-to-order-lines.sql.js";
import { revenueScope, SOLD_LINE } from "./revenue-scope.sql.js";

/**
 * Le premier jour où l'on cherche une commande : avant l'ouverture du commerce,
 * donc « sans borne de date » sous la règle du périmètre, qui en exige une.
 */
const BEFORE_ANY_ORDER = "2000-01-01";

/**
 * Le catalogue servi et la dernière commande de chaque article, en une
 * requête : un `LATERAL` par article sur l'index `order_lines(sku)`.
 */
@Injectable()
export class PrismaDormantProductsReader extends DormantProductsReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  servedProducts(today: string): Promise<readonly ServedProductTally[]> {
    return this.prisma.$queryRaw<ServedProductTally[]>(Prisma.sql`
      SELECT
        "ci"."sku" AS "sku",
        "ci"."name" AS "name",
        "cc"."name" AS "familyName",
        to_char(("ci"."received_at" AT TIME ZONE 'UTC') AT TIME ZONE ${BUSINESS_TIME_ZONE}, 'YYYY-MM-DD')
          AS "receivedOn",
        "last"."day" AS "lastOrderedOn"
      FROM "catalog_items" "ci"
      JOIN "catalog_categories" "cc" ON "cc"."id" = "ci"."category_id"
      LEFT JOIN LATERAL (
        SELECT to_char(MAX(${LOCAL_PLACED_AT}::date), 'YYYY-MM-DD') AS "day"
        FROM "order_lines" "l"
        JOIN "orders" "o" ON "o"."id" = "l"."order_id"
        ${revenueScope({ from: BEFORE_ANY_ORDER, to: today })}
          AND "l"."sku" = "ci"."sku"
          AND ${SOLD_LINE}
      ) "last" ON TRUE
      WHERE "ci"."withdrawn_at" IS NULL
        AND "ci"."operation_only" = false`);
  }
}
