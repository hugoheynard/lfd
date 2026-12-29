import {
  FLOW_RATE_FULFILLMENTS,
  FLOW_RATE_SETTLEMENTS,
  type FlowRateFulfillment,
  type FlowRateSettlement,
} from "@lfd/backoffice-contracts";
import { Injectable } from "@nestjs/common";

import { Prisma } from "../../../../platform/database/client/client.js";
import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { TechnicalError } from "../../../../platform/shared/errors/app-error.js";
import {
  FlowRateReader,
  type FlowGestureCount,
  type FlowGestureCounts,
  type FlowWeekCounts,
} from "../domain/ports/flow-rate.reader.js";
import type { DayWindow } from "../domain/services/flow-rate-period.js";
import type { FlowCell } from "../domain/services/flow-rate-tally.js";

/** La clé de la ligne unique du jour de mesure (CHECK `accounting_adjustment_measure_single_row`). */
const MEASURE_ID = "measure";

/**
 * **Les commandes servies d'une fenêtre, et ce qu'on en sait** : le mode, le
 * règlement, « rattrapée » (au moins une ligne de trace) et « non résolue »
 * (pas remise, ou à l'arrêt ouvert).
 *
 * Une commande `no_show` n'est JAMAIS non résolue, arrêt ouvert compris : le
 * comptoir a déclaré que le client n'est pas venu, par le geste normal — ni
 * rattrapage, ni souffrance. Elle reste au dénominateur et compte comme passée
 * par le flux (décidé le 2026-11-29, `le-pointage-et-les-rattrapages.md`).
 *
 * Une commande qu'une proposition VIVANTE retient (en attente, ou une
 * validation en cours) est en souffrance, même déjà rattrapée : elle ne
 * devient « rattrapée » qu'à l'exécution, quand la trace est écrite
 * (`le-pointage-et-les-rattrapages.md`).
 *
 * Trois tables du même bloc et du même schéma, `orders`,
 * `accounting_adjustment` et `accounting_adjustment_proposal` ; ni la trace
 * ni la proposition n'ont de clé étrangère, d'où les `EXISTS` plutôt qu'une
 * relation.
 *
 * Le règlement suit `ON_ACCOUNT_ORDER` (`prisma-counter-account-outstanding.reader.ts`,
 * relu le 2026-11-29) : le lieu hors de chez nous d'abord — la caisse de la
 * boutique (`shop_till` et `shop_till_prepaid`, la même caisse),
 * l'application tierce, ou la facture faite hors de l'application —, sinon au compte quand rien n'est dû en ligne
 * (`not_required`), sinon la carte. Chaque lieu est nommé : un lieu inconnu
 * rend `NULL`, que `settlementOf` refuse plutôt que de le ranger au compte.
 */
function servedOrders(window: DayWindow, openStopOrderIds: readonly string[]): Prisma.Sql {
  return Prisma.sql`
    SELECT o."fulfillment_method"::text AS fulfillment,
           CASE WHEN o."settlement_venue" IS NOT NULL THEN
                  CASE o."settlement_venue"::text
                    WHEN 'shop_till' THEN 'shop_till'
                    WHEN 'shop_till_prepaid' THEN 'shop_till'
                    WHEN 'third_party_app' THEN 'third_party_app'
                    WHEN 'billed_outside' THEN 'billed_outside'
                  END
                WHEN o."payment_status" = 'not_required' THEN 'account'
                ELSE 'card' END AS settlement,
           to_char(date_trunc('week', o."requested_delivery_date"::timestamp), 'YYYY-MM-DD') AS week_start,
           EXISTS (
             SELECT 1 FROM "public"."accounting_adjustment" a WHERE a."order_id" = o."id"
           ) AS adjusted,
           EXISTS (
             SELECT 1 FROM "public"."accounting_adjustment_proposal" p
              WHERE p."order_id" = o."id" AND p."status" IN ('pending', 'executing')
           ) AS proposal_live,
           (o."status" <> 'no_show'
             AND (o."handed_over_at" IS NULL OR o."id" = ANY (${[...openStopOrderIds]}::text[])))
             AS unresolved
      FROM "public"."orders" o
     WHERE ${servedIn(window)}`;
}

/**
 * « Servie dans la fenêtre » : le jour demandé y tombe, ni brouillon ni
 * annulée — sauf une commande touchée par un rattrapage, qui compte toujours
 * (`le-pointage-et-les-rattrapages.md`) : une annulation constatée, ou
 * l'arrêt constaté d'une commande annulée, a demandé un geste manuel. Un
 * complément constaté après coup n'y entre jamais (§ 35) : c'est l'artefact
 * d'un rattrapage, et son origine en porte déjà la trace.
 */
function servedIn(window: DayWindow): Prisma.Sql {
  return Prisma.sql`o."requested_delivery_date" >= ${window.from}::date
       AND o."requested_delivery_date" < ${window.to}::date
       AND o."supply" <> 'after_the_fact'
       AND (o."status" NOT IN ('draft', 'cancelled')
            OR EXISTS (
              SELECT 1 FROM "public"."accounting_adjustment" t WHERE t."order_id" = o."id"
            ))`;
}

/**
 * Les trois comptes d'un groupe, exclusifs : une proposition vivante met la
 * commande en souffrance, même rattrapée ; sinon, une commande rattrapée
 * n'est jamais aussi en souffrance.
 */
const COUNTS = Prisma.sql`COUNT(*)::int AS served,
       COUNT(*) FILTER (WHERE adjusted AND NOT proposal_live)::int AS adjusted,
       COUNT(*) FILTER (WHERE proposal_live OR (NOT adjusted AND unresolved))::int AS suffering`;

interface CellRow {
  readonly fulfillment: string;
  readonly settlement: string | null;
  readonly served: number;
  readonly adjusted: number;
  readonly suffering: number;
}

interface WeekRow {
  readonly week_start: string;
  readonly served: number;
  readonly adjusted: number;
  readonly suffering: number;
}

interface GestureRow {
  readonly axis: "gesture" | "reason";
  readonly code: string;
  readonly gestures: number;
  readonly orders: number;
}

/**
 * **Adaptateur Prisma du taux** — chaque lecture est UNE requête qui compte ;
 * seuls les comptes reviennent. Lecture seule, staff : le taux couvre toutes
 * les clientèles, sans mur de société.
 */
@Injectable()
export class PrismaFlowRateReader extends FlowRateReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async measuredFrom(): Promise<Date | null> {
    const row = await this.prisma.accountingAdjustmentMeasure.findUnique({
      where: { id: MEASURE_ID },
      select: { measuredFrom: true },
    });
    return row?.measuredFrom ?? null;
  }

  async cellsBetween(
    window: DayWindow,
    openStopOrderIds: readonly string[],
  ): Promise<readonly FlowCell[]> {
    const rows = await this.prisma.$queryRaw<readonly CellRow[]>`
      WITH served AS (${servedOrders(window, openStopOrderIds)})
      SELECT fulfillment, settlement, ${COUNTS}
        FROM served
       GROUP BY fulfillment, settlement`;
    return rows.map((row) => ({
      fulfillment: fulfillmentOf(row.fulfillment),
      settlement: settlementOf(row.settlement),
      served: row.served,
      adjusted: row.adjusted,
      suffering: row.suffering,
    }));
  }

  async weeksBetween(
    window: DayWindow,
    openStopOrderIds: readonly string[],
  ): Promise<readonly FlowWeekCounts[]> {
    const rows = await this.prisma.$queryRaw<readonly WeekRow[]>`
      WITH served AS (${servedOrders(window, openStopOrderIds)})
      SELECT week_start, ${COUNTS}
        FROM served
       GROUP BY week_start
       ORDER BY week_start`;
    return rows.map((row) => ({
      weekStart: row.week_start,
      served: row.served,
      adjusted: row.adjusted,
      suffering: row.suffering,
    }));
  }

  /**
   * Par geste ET par motif en une requête (`GROUPING SETS`) : chaque ligne
   * dit son axe. Toutes les lignes de trace d'une commande servie comptent,
   * même enregistrées après la fenêtre.
   */
  async gesturesBetween(window: DayWindow): Promise<FlowGestureCounts> {
    const rows = await this.prisma.$queryRaw<readonly GestureRow[]>`
      SELECT CASE WHEN GROUPING(a."gesture") = 0 THEN 'gesture' ELSE 'reason' END AS axis,
             CASE WHEN GROUPING(a."gesture") = 0 THEN a."gesture" ELSE a."reason_code" END AS code,
             COUNT(*)::int AS gestures,
             COUNT(DISTINCT a."order_id")::int AS orders
        FROM "public"."accounting_adjustment" a
        JOIN "public"."orders" o ON o."id" = a."order_id"
       WHERE ${servedIn(window)}
       GROUP BY GROUPING SETS ((a."gesture"), (a."reason_code"))`;
    return {
      byGesture: rows.filter((row) => row.axis === "gesture").map(gestureCountOf),
      byReason: rows.filter((row) => row.axis === "reason").map(gestureCountOf),
    };
  }
}

function gestureCountOf(row: GestureRow): FlowGestureCount {
  return { code: row.code, gestures: row.gestures, orders: row.orders };
}

function fulfillmentOf(value: string): FlowRateFulfillment {
  const known = FLOW_RATE_FULFILLMENTS.find((fulfillment) => fulfillment === value);
  if (known === undefined) {
    throw new UnknownFlowRateModeError("mode d'acheminement", value);
  }
  return known;
}

function settlementOf(value: string | null): FlowRateSettlement {
  const known = FLOW_RATE_SETTLEMENTS.find((settlement) => settlement === value);
  if (known === undefined) {
    throw new UnknownFlowRateModeError("règlement", value ?? "lieu de règlement inconnu");
  }
  return known;
}

/** Une valeur que le taux ne sait pas ranger : un mode neuf en base, que le contrat ne connaît pas. */
class UnknownFlowRateModeError extends TechnicalError {
  constructor(kind: string, value: string) {
    super(
      "accounting.adjustment.flow_rate_mode_unknown",
      `Le taux de commandes sans rattrapage a lu un ${kind} qu'il ne sait pas ranger (« ${value} ») : ` +
        "il n'est pas affiché plutôt que faux. Signalez-le à l'équipe technique.",
    );
  }
}
