import type { RevenueClient } from "@lfd/backoffice-contracts";
import { Injectable } from "@nestjs/common";

import { Prisma } from "../../../platform/database/client/client.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import { RevenueReportReader } from "../domain/ports/revenue-report.reader.js";
import type { DaySpan } from "../domain/revenue/revenue-periods.js";
import type { RevenueTally } from "../domain/revenue/revenue-report.js";
import { REVENUE_ORDER_STATUSES, REVENUE_PAYMENT_STATUSES } from "../domain/revenue-scope.js";
import { LOCAL_PLACED_AT } from "./made-to-order-lines.sql.js";

/** TTC − TVA : la définition de `revenueHtCentsOf` (`reporting/domain/services/sales-summary.ts`). */
const REVENUE_HT = Prisma.sql`SUM("o"."total_cents" - "o"."vat_cents")::int`;

/** Marchandises HT : la définition de `goodsCents` (`revenue-scope.ts`), en SQL. */
const GOODS_HT = Prisma.sql`SUM(GREATEST(0,
  "o"."subtotal_cents" - "o"."discount_cents" - "o"."voucher_discount_cents"))::int`;

/**
 * Les commandes qui comptent dans le CA — la règle de `revenueWhere`, en SQL —
 * sur les jours de passation à Paris. La borne brute sur `created_at`, élargie
 * d'un jour de chaque côté, garde l'index.
 */
function revenueScope(span: DaySpan): Prisma.Sql {
  return Prisma.sql`
    WHERE "o"."created_at" >= ${span.from}::date - 1
      AND "o"."created_at" < ${span.to}::date + 2
      AND ${LOCAL_PLACED_AT}::date BETWEEN ${span.from}::date AND ${span.to}::date
      AND "o"."status"::text IN (${Prisma.join([...REVENUE_ORDER_STATUSES])})
      AND "o"."payment_status"::text IN (${Prisma.join([...REVENUE_PAYMENT_STATUSES])})
      AND "o"."settlement_venue" IS NULL
      AND "o"."offer_nature" IS NULL`;
}

/**
 * Le CA par jour et ses premiers clients : deux requêtes, des `GROUP BY` côté
 * base — une année de commandes n'est jamais chargée ligne à ligne.
 */
@Injectable()
export class PrismaRevenueReportReader extends RevenueReportReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  tallies(span: DaySpan): Promise<readonly RevenueTally[]> {
    return this.prisma.$queryRaw<RevenueTally[]>(Prisma.sql`
      SELECT
        to_char(${LOCAL_PLACED_AT}, 'YYYY-MM-DD') AS "day",
        COALESCE("o"."clientele"::text, 'unknown') AS "clientele",
        "o"."fulfillment_method"::text AS "fulfillment",
        COUNT(*)::int AS "orders",
        ${REVENUE_HT} AS "revenueHtCents",
        SUM("o"."total_cents")::int AS "revenueTtcCents",
        ${GOODS_HT} AS "goodsHtCents"
      FROM "orders" "o"
      ${revenueScope(span)}
      GROUP BY 1, 2, 3
      ORDER BY 1, 2, 3`);
  }

  topClients(span: DaySpan, limit: number): Promise<readonly RevenueClient[]> {
    return this.prisma.$queryRaw<RevenueClient[]>(Prisma.sql`
      SELECT
        CASE WHEN "o"."company_id" IS NULL
          THEN 'person:' || "o"."placed_by_user_id"
          ELSE 'company:' || "o"."company_id" END AS "clientKey",
        CASE WHEN "o"."company_id" IS NULL THEN 'person' ELSE 'company' END AS "kind",
        "o"."company_id" AS "companyId",
        MAX(CASE WHEN "o"."company_id" IS NULL
          THEN btrim("u"."first_name" || ' ' || "u"."last_name")
          ELSE COALESCE(NULLIF(btrim("c"."enseigne"), ''), "c"."raison_sociale") END) AS "name",
        COUNT(*)::int AS "orders",
        ${REVENUE_HT} AS "revenueHtCents"
      FROM "orders" "o"
      LEFT JOIN "companies" "c" ON "c"."id" = "o"."company_id"
      JOIN "users" "u" ON "u"."id" = "o"."placed_by_user_id"
      ${revenueScope(span)}
      GROUP BY 1, 2, 3
      ORDER BY "revenueHtCents" DESC, 1
      LIMIT ${limit}`);
  }
}
