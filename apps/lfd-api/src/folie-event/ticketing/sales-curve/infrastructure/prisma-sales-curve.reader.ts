import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { SalesCurveReader, type DailySales } from "../domain/ports/sales-curve.reader.js";

/**
 * Le même compte que « émis » au bilan (`event-report.sql.ts`), rangé par jour :
 * une revente émet un billet à l'acheteur le jour où elle se conclut, et s'y
 * retire. La société est dans chaque `where`.
 */
@Injectable()
export class PrismaSalesCurveReader extends SalesCurveReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  of(eventId: string, legalEntityId: string): Promise<readonly DailySales[]> {
    return this.prisma.$queryRaw<readonly DailySales[]>`
      WITH "issued" AS (
        SELECT t."ticket_type_id", t."issued_at" AS "at", 1 AS "places"
          FROM "folie_event"."ticket" t
         WHERE t."event_id" = ${eventId} AND t."legal_entity_id" = ${legalEntityId}
           AND t."reissued_from" IS NULL
           AND (t."purchase_id" IS NOT NULL OR t."registration_id" IS NOT NULL)
        UNION ALL
        SELECT l."ticket_type_id", l."settled_at", -1
          FROM "folie_event"."resale_listing" l
         WHERE l."event_id" = ${eventId} AND l."legal_entity_id" = ${legalEntityId}
           AND l."state" = 'sold'
      ), "daily" AS (
        SELECT i."ticket_type_id",
               to_char(i."at" AT TIME ZONE 'Europe/Paris', 'YYYY-MM-DD') AS "day",
               sum(i."places")::int AS "count"
          FROM "issued" i
         GROUP BY 1, 2
      )
      SELECT d."ticket_type_id" AS "ticketTypeId", d."day", d."count",
             (SELECT t."print_ticket_type_name" ->> 'fr'
                FROM "folie_event"."ticket" t
               WHERE t."ticket_type_id" = d."ticket_type_id" AND t."legal_entity_id" = ${legalEntityId}
               ORDER BY t."issued_at" DESC, t."id" DESC LIMIT 1) AS "printedName"
        FROM "daily" d
       WHERE d."count" <> 0
       ORDER BY d."day", d."ticket_type_id"`;
  }
}
