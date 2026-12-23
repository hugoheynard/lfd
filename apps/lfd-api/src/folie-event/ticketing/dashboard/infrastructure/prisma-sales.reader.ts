import { Injectable } from "@nestjs/common";

import { Prisma } from "../../../../platform/database/client/client.js";
import { PrismaService } from "../../../../platform/database/prisma.service.js";
import type { MoneyFigures } from "../../report/domain/ports/event-report.reader.js";
import { moneyByCompany } from "../../report/infrastructure/event-report.sql.js";
import {
  SalesReader,
  type ComparedSales,
  type PeriodSales,
  type TakenTickets,
} from "../domain/ports/sales.reader.js";
import type { ComparedPeriods, Period } from "../domain/week.js";

interface SalesRow extends TakenTickets {
  readonly collectedCents: number;
}

/** Les deux semaines en une requête, les totaux en une autre : la base se paie à l'opération. */
@Injectable()
export class PrismaSalesReader extends SalesReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async during(
    { current, previous }: ComparedPeriods,
    legalEntityIds: readonly string[],
  ): Promise<ComparedSales> {
    const rows = await this.prisma.$queryRaw<readonly SalesRow[]>(
      Prisma.sql`${salesDuring(current, legalEntityIds)}
                 UNION ALL
                 ${salesDuring(previous, legalEntityIds)}
                 ORDER BY "from" DESC`,
    );
    return { current: salesOf(rows[0]), previous: salesOf(rows[1]) };
  }

  totals(
    legalEntityIds: readonly string[],
  ): Promise<readonly (MoneyFigures & { readonly legalEntityId: string })[]> {
    return this.prisma.$queryRaw(moneyByCompany(legalEntityIds));
  }
}

function salesOf(row: SalesRow | undefined): PeriodSales {
  const { paid = 0, offered = 0, free = 0, collectedCents = 0 } = row ?? {};
  return { tickets: { paid, offered, free }, collectedCents };
}

/**
 * Une ligne, même sans vente. Une place revendue compte une fois, à la date du dernier
 * acheteur : le billet du vendeur se retire, comme au bilan.
 */
function salesDuring({ from, to }: Period, legalEntityIds: readonly string[]): Prisma.Sql {
  const companies = Prisma.sql`= ANY(${[...legalEntityIds]}::text[])`;
  const offered = Prisma.sql`(t."offer_id" IS NOT NULL OR t."reissued_offer_id" IS NOT NULL)`;
  return Prisma.sql`
    SELECT ${from}::timestamptz AS "from",
           (count(*) FILTER (WHERE t."purchase_id" IS NOT NULL))::int AS "paid",
           (count(*) FILTER (WHERE ${offered}))::int AS "offered",
           (count(*) FILTER (WHERE t."purchase_id" IS NULL AND NOT ${offered}))::int AS "free",
           (SELECT coalesce(sum(p."total_cents"), 0)
              FROM "folie_event"."purchase" p
             WHERE p."legal_entity_id" ${companies}
               AND p."paid_at" >= ${from} AND p."paid_at" < ${to})::float8 AS "collectedCents"
      FROM "folie_event"."ticket" t
     WHERE t."legal_entity_id" ${companies} AND t."reissued_from" IS NULL
       AND t."cancellation_reason" IS DISTINCT FROM 'resold'
       AND t."issued_at" >= ${from} AND t."issued_at" < ${to}`;
}
