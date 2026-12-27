import type { OrderRhythmSource } from "@lfd/backoffice-contracts";
import { Injectable } from "@nestjs/common";

import { Prisma } from "../../../platform/database/client/client.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import { OrderRhythmTallyReader } from "../domain/ports/order-rhythm-tally.reader.js";
import type { DaySpan } from "../domain/revenue/revenue-periods.js";
import type { PlacementTally } from "../domain/rhythm/order-rhythm.js";
import { LOCAL_PLACED_AT } from "./made-to-order-lines.sql.js";
import {
  ADOPTION_AUTOMATIC,
  ADOPTION_BY_TEAM,
  ADOPTION_COUNTED,
  placedWithin,
} from "./prisma-order-adoption.reader.js";

/** Une requête, comptée en base : au plus une ligne par société et par heure commandée. */
@Injectable()
export class PrismaOrderRhythmTallyReader extends OrderRhythmTallyReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  placements(span: DaySpan, source: OrderRhythmSource): Promise<readonly PlacementTally[]> {
    const byClient = source === "client" ? Prisma.sql`AND NOT (${ADOPTION_BY_TEAM})` : Prisma.empty;
    return this.prisma.$queryRaw<PlacementTally[]>(Prisma.sql`
      SELECT
        "c"."id" AS "companyId",
        COALESCE(NULLIF(btrim("c"."enseigne"), ''), "c"."raison_sociale") AS "name",
        "c"."naf_code" AS "nafCode",
        to_char(${LOCAL_PLACED_AT}, 'YYYY-MM-DD') AS "day",
        EXTRACT(HOUR FROM ${LOCAL_PLACED_AT})::int AS "hour",
        COUNT(*)::int AS "orders"
      FROM "orders" "o"
      JOIN "companies" "c" ON "c"."id" = "o"."company_id"
      WHERE ${placedWithin(span)} AND ${ADOPTION_COUNTED}
        AND NOT ${ADOPTION_AUTOMATIC} ${byClient}
      GROUP BY 1, 2, 3, 4, 5`);
  }
}
