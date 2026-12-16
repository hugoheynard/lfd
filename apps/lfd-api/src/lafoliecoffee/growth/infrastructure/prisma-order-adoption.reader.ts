import { Injectable } from "@nestjs/common";

import { Prisma } from "../../../platform/database/client/client.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import { ADOPTION_ORDER_STATUSES, type AdoptionTally } from "../domain/adoption/order-adoption.js";
import { OrderAdoptionReader } from "../domain/ports/order-adoption.reader.js";
import type { RevenuePeriods } from "../domain/revenue/revenue-periods.js";
import { REVENUE_PAYMENT_STATUSES } from "../domain/revenue-scope.js";
import { LOCAL_PLACED_AT } from "./made-to-order-lines.sql.js";

const BY_TEAM = Prisma.sql`"o"."placed_by_staff_id" IS NOT NULL`;

/** La saisie humaine l'emporte sur la provenance, comme dans `orderOriginOf`. */
const AUTOMATIC = Prisma.sql`("o"."placed_by_staff_id" IS NULL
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

/**
 * Une seule requête, comptée en base. Le périmètre diffère du chiffre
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
        COUNT(*)::int AS "orders",
        (COUNT(*) FILTER (WHERE ${BY_TEAM}))::int AS "teamOrders",
        (COUNT(*) FILTER (WHERE NOT (${BY_TEAM}) AND NOT ${AUTOMATIC}))::int AS "clientOrders",
        (COUNT(*) FILTER (WHERE ${AUTOMATIC}))::int AS "automaticOrders"
      FROM "orders" "o"
      WHERE "o"."created_at" >= ${previous.from}::date - 1
        AND "o"."created_at" < ${current.to}::date + 2
        AND (${LOCAL_PLACED_AT}::date BETWEEN ${current.from}::date AND ${current.to}::date
          OR ${LOCAL_PLACED_AT}::date BETWEEN ${previous.from}::date AND ${previous.to}::date)
        AND "o"."status"::text IN (${Prisma.join([...ADOPTION_ORDER_STATUSES])})
        AND "o"."payment_status"::text IN (${Prisma.join([...REVENUE_PAYMENT_STATUSES])})
        AND "o"."supply"::text <> 'after_the_fact'
        AND "o"."offer_nature" IS NULL
      GROUP BY 1, 2
      ORDER BY 1, 2`);
  }
}
