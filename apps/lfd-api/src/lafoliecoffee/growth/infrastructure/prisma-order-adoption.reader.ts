import { Injectable } from "@nestjs/common";

import { Prisma } from "../../../platform/database/client/client.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import { ADOPTION_ORDER_STATUSES, type AdoptionTally } from "../domain/adoption/order-adoption.js";
import type {
  AdoptionAccountTally,
  AdoptionDayTally,
} from "../domain/adoption/order-adoption-trend.js";
import { OrderAdoptionReader } from "../domain/ports/order-adoption.reader.js";
import type { DaySpan, RevenuePeriods } from "../domain/revenue/revenue-periods.js";
import { REVENUE_PAYMENT_STATUSES } from "../domain/revenue-scope.js";
import { LOCAL_PLACED_AT } from "./made-to-order-lines.sql.js";

/** Saisie par l'équipe. */
export const ADOPTION_BY_TEAM = Prisma.sql`"o"."placed_by_staff_id" IS NOT NULL`;

/** La saisie humaine l'emporte sur la provenance, comme dans `orderOriginOf`. */
export const ADOPTION_AUTOMATIC = Prisma.sql`("o"."placed_by_staff_id" IS NULL
  AND ("o"."from_subscription_id" IS NOT NULL OR "o"."from_planned_column_id" IS NOT NULL))`;

/**
 * Une commande sans jour demandé est rangée « à l'avance », sauf prise en
 * vitrine : la vitrine ne sert que le jour même.
 */
const HORIZON = Prisma.sql`CASE
  WHEN "o"."entry_shortcut"::text = 'immediate_pickup' THEN 'immediate_pickup'
  WHEN "o"."supply"::text = 'shelf'
    OR "o"."requested_delivery_date" <= ${LOCAL_PLACED_AT}::date THEN 'same_day'
  ELSE 'in_advance' END`;

const COUNTS = Prisma.sql`COUNT(*)::int AS "orders",
        (COUNT(*) FILTER (WHERE ${ADOPTION_BY_TEAM}))::int AS "teamOrders",
        (COUNT(*) FILTER (WHERE NOT (${ADOPTION_BY_TEAM}) AND NOT ${ADOPTION_AUTOMATIC}))::int AS "clientOrders",
        (COUNT(*) FILTER (WHERE ${ADOPTION_AUTOMATIC}))::int AS "automaticOrders"`;

/** Le périmètre, écrit une fois : les chiffres, l'évolution et les comptes parlent des mêmes commandes. */
export const ADOPTION_COUNTED = Prisma.sql`"o"."status"::text IN (${Prisma.join([...ADOPTION_ORDER_STATUSES])})
        AND "o"."payment_status"::text IN (${Prisma.join([...REVENUE_PAYMENT_STATUSES])})
        AND "o"."supply"::text <> 'after_the_fact'
        AND "o"."offer_nature" IS NULL`;

/** Les jours de passation à Paris de `span` ; la borne brute, plus large d'un jour, garde l'index. */
export function placedWithin(span: DaySpan): Prisma.Sql {
  return Prisma.sql`"o"."created_at" >= ${span.from}::date - 1
        AND "o"."created_at" < ${span.to}::date + 2
        AND ${LOCAL_PLACED_AT}::date BETWEEN ${span.from}::date AND ${span.to}::date`;
}

/**
 * Des requêtes comptées en base. Le périmètre diffère du chiffre
 * d'affaires sur deux points : les commandes réglées à la caisse de la boutique
 * y sont (l'équipe les a bien prises), et les compléments constatés après coup
 * n'y sont pas (personne n'a commandé). Les offertes restent dehors.
 */
@Injectable()
export class PrismaOrderAdoptionReader extends OrderAdoptionReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  tallies({ current, previous }: RevenuePeriods): Promise<readonly AdoptionTally[]> {
    return this.prisma.$queryRaw<AdoptionTally[]>(Prisma.sql`
      SELECT
        CASE WHEN ${LOCAL_PLACED_AT}::date >= ${current.from}::date
          THEN 'current' ELSE 'previous' END AS "period",
        ${HORIZON} AS "horizon",
        ${COUNTS}
      FROM "orders" "o"
      WHERE "o"."created_at" >= ${previous.from}::date - 1
        AND "o"."created_at" < ${current.to}::date + 2
        AND (${LOCAL_PLACED_AT}::date BETWEEN ${current.from}::date AND ${current.to}::date
          OR ${LOCAL_PLACED_AT}::date BETWEEN ${previous.from}::date AND ${previous.to}::date)
        AND ${ADOPTION_COUNTED}
      GROUP BY 1, 2
      ORDER BY 1, 2`);
  }

  dayTallies(span: DaySpan): Promise<readonly AdoptionDayTally[]> {
    return this.prisma.$queryRaw<AdoptionDayTally[]>(Prisma.sql`
      SELECT
        to_char(${LOCAL_PLACED_AT}::date, 'YYYY-MM-DD') AS "day",
        ${HORIZON} AS "horizon",
        ${COUNTS}
      FROM "orders" "o"
      WHERE ${placedWithin(span)} AND ${ADOPTION_COUNTED}
      GROUP BY 1, 2
      ORDER BY 1, 2`);
  }

  /** Une société par son enseigne, un particulier par son nom : la règle des premiers clients. */
  topTeamAccounts(span: DaySpan, limit: number): Promise<readonly AdoptionAccountTally[]> {
    return this.prisma.$queryRaw<AdoptionAccountTally[]>(Prisma.sql`
      SELECT "horizon", "clientKey", "companyId", "name", "orders", "teamOrders"
      FROM (
        SELECT "tallied".*,
          ROW_NUMBER() OVER (
            PARTITION BY "horizon" ORDER BY "teamOrders" DESC, "orders" DESC, "clientKey"
          ) AS "rank"
        FROM (
          SELECT
            ${HORIZON} AS "horizon",
            CASE WHEN "o"."company_id" IS NULL
              THEN 'person:' || "o"."placed_by_user_id"
              ELSE 'company:' || "o"."company_id" END AS "clientKey",
            "o"."company_id" AS "companyId",
            MAX(CASE WHEN "o"."company_id" IS NULL
              THEN btrim("u"."first_name" || ' ' || "u"."last_name")
              ELSE COALESCE(NULLIF(btrim("c"."enseigne"), ''), "c"."raison_sociale") END) AS "name",
            COUNT(*)::int AS "orders",
            (COUNT(*) FILTER (WHERE ${ADOPTION_BY_TEAM}))::int AS "teamOrders"
          FROM "orders" "o"
          LEFT JOIN "companies" "c" ON "c"."id" = "o"."company_id"
          JOIN "users" "u" ON "u"."id" = "o"."placed_by_user_id"
          WHERE ${placedWithin(span)} AND ${ADOPTION_COUNTED}
          GROUP BY 1, 2, 3
        ) "tallied"
        WHERE "teamOrders" > 0
      ) "ranked"
      WHERE "rank" <= ${limit}
      ORDER BY "horizon", "rank"`);
  }
}
