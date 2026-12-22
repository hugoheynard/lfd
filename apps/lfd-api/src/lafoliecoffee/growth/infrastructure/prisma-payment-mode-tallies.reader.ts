import type { RevenuePaymentMode } from "@lfd/backoffice-contracts";
import { Injectable } from "@nestjs/common";

import { EntitiesInService } from "../../../legal-entities/channels/readings/entities-in-service.js";
import { Prisma } from "../../../platform/database/client/client.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import { collectionMeansAtSql } from "../../accounting/infrastructure/collection-means-at.sql.js";
import { PaymentModeTalliesReader } from "../domain/ports/payment-mode-tallies.reader.js";
import type { PaymentModeTally } from "../domain/revenue/revenue-payment-modes.js";
import type { DaySpan } from "../domain/revenue/revenue-periods.js";
import { LOCAL_PLACED_AT } from "./made-to-order-lines.sql.js";
import { REVENUE_HT, revenueScope } from "./revenue-scope.sql.js";

const CARD: RevenuePaymentMode = "card";
const UNCONFIRMED: RevenuePaymentMode = "unconfirmed";

/** Aucune entité en service : personne n'a pu choisir de moyen. */
const NO_ENTITY = "";

/** Le payeur copié sur la commande ; celles d'avant la colonne se paient elles-mêmes. */
const PAYER = Prisma.sql`COALESCE("o"."billed_company_id", "o"."company_id")`;

const PLACED_AT = Prisma.sql`("o"."created_at" AT TIME ZONE 'UTC')`;

/**
 * Le mode d'une commande : encaissée par carte, ou au compte par le moyen que
 * son payeur avait **le jour de la commande** — un client passé au virement en
 * décembre reste au prélèvement en novembre.
 */
function modeSql(legalEntityId: string): Prisma.Sql {
  const means = collectionMeansAtSql({
    payer: PAYER,
    instant: PLACED_AT,
    legalEntityId,
    unconfirmed: UNCONFIRMED,
  });
  return Prisma.sql`CASE WHEN "o"."payment_status"::text = 'paid' THEN ${CARD} ELSE ${means} END`;
}

/**
 * Le périmètre du chiffre d'affaires, réduit aux commandes d'une société qui
 * ont un règlement : un total nul que personne n'a voulu au compte (`free`,
 * `settlementRegimeOf`) n'a pas de mode de paiement.
 */
@Injectable()
export class PrismaPaymentModeTalliesReader extends PaymentModeTalliesReader {
  constructor(
    private readonly prisma: PrismaService,
    private readonly inService: EntitiesInService,
  ) {
    super();
  }

  async talliesOf(spans: readonly DaySpan[]): Promise<readonly PaymentModeTally[]> {
    const from = spans.map((span) => span.from).sort()[0];
    const to = spans
      .map((span) => span.to)
      .sort()
      .at(-1);
    if (from === undefined || to === undefined) {
      return [];
    }
    // La plus ancienne en service, comme la grille de suivi (`sales-sheet-steps.batch.ts`).
    const entity = (await this.inService.list())[0];
    const mode = modeSql(entity?.id ?? NO_ENTITY);
    const rows = spans.map(
      (span, index) => Prisma.sql`(${index}::int, ${span.from}::date, ${span.to}::date)`,
    );
    return this.prisma.$queryRaw<PaymentModeTally[]>(Prisma.sql`
      WITH "classed" AS (
        SELECT ${LOCAL_PLACED_AT}::date AS "day", "o"."company_id", ${mode} AS "mode",
          "o"."total_cents", "o"."vat_cents"
        FROM "orders" "o"
        ${revenueScope({ from, to })}
          AND "o"."company_id" IS NOT NULL
          AND ("o"."payment_status"::text = 'paid' OR "o"."total_cents" > 0
            OR "o"."intended_settlement"::text = 'account')
      )
      SELECT "s"."index" AS "spanIndex", "o"."company_id" AS "companyId", "o"."mode" AS "mode",
        COUNT(*)::int AS "orders",
        ${REVENUE_HT} AS "revenueHtCents"
      FROM (VALUES ${Prisma.join(rows)}) AS "s" ("index", "from", "to")
      JOIN "classed" "o" ON "o"."day" BETWEEN "s"."from" AND "s"."to"
      GROUP BY 1, 2, 3
      ORDER BY 1, 2, 3`);
  }
}
