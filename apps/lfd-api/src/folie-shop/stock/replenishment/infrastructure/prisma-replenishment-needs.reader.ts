import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { Clock } from "../../../../platform/time/clock.js";
import {
  ReplenishmentNeedsReader,
  type ReplenishmentNeeds,
  type ShortShelf,
  type WarehouseOffer,
} from "../domain/ports/replenishment-needs.reader.js";

/** Au plus autant de besoins par lecture. */
const NEEDS_MAX = 2_000;

interface NeedRow {
  readonly location_id: string;
  readonly location_name: string;
  readonly item_ref: string;
  readonly available: number;
  /** `null` : cette ligne est l'offre d'un entrepôt, pas un besoin. */
  readonly location_kind: "shop" | "online" | null;
  readonly host_id: string | null;
  readonly minimum: number | null;
  readonly target: number | null;
  readonly incoming: number | null;
  readonly drafted: number | null;
}

/**
 * Adaptateur SQL : une instruction, donc un seul instant des soldes, des
 * réservations et des transferts. Le tri du SQL n'est qu'un filtre : le
 * domaine recalcule chaque manque.
 */
@Injectable()
export class PrismaReplenishmentNeedsReader extends ReplenishmentNeedsReader {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
  ) {
    super();
  }

  async read(): Promise<ReplenishmentNeeds> {
    const now = this.clock.now();
    const rows = await this.prisma.$queryRaw<NeedRow[]>`
      WITH "watched" AS (
        SELECT r."location_id", r."item_ref", r."minimum", r."target",
               l."name", l."kind"::text AS "kind", l."hosted_in_id"
        FROM "folie_shop"."stock_replenishment_rule" r
        JOIN "folie_shop"."stock_location" l ON l."id" = r."location_id" AND l."status" = 'active'
        WHERE r."withdrawn_at" IS NULL
      ), "free" AS (
        SELECT a."location_id", a."item_ref",
               SUM(a."on_hand" - a."reserved" + COALESCE((
                 SELECT SUM(v."quantity") FROM "folie_shop"."stock_reservation" v
                 WHERE v."location_id" = a."location_id" AND v."item_ref" = a."item_ref"
                   AND v."lot_ref" = a."lot_ref" AND v."state" = 'live' AND v."expires_at" <= ${now}
               ), 0))::int AS "pieces"
        FROM "folie_shop"."stock_allocation" a
        WHERE a."item_ref" IN (SELECT "item_ref" FROM "watched")
        GROUP BY a."location_id", a."item_ref"
      ), "moving" AS (
        SELECT t."origin_id", t."destination_id", t."status"::text AS "status",
               n."item_ref", n."quantity"
        FROM "folie_shop"."stock_transfer" t
        JOIN "folie_shop"."stock_transfer_line" n ON n."transfer_id" = t."id"
        WHERE t."status" IN ('draft', 'prepared', 'shipped')
          AND n."item_ref" IN (SELECT "item_ref" FROM "watched")
      ), "toward" AS (
        SELECT "destination_id", "item_ref",
               COALESCE(SUM("quantity") FILTER (WHERE "status" = 'shipped'), 0)::int AS "incoming",
               COALESCE(SUM("quantity") FILTER (WHERE "status" <> 'shipped'), 0)::int AS "drafted"
        FROM "moving" GROUP BY "destination_id", "item_ref"
      ), "leaving" AS (
        SELECT "origin_id", "item_ref", SUM("quantity")::int AS "pieces"
        FROM "moving" WHERE "status" = 'draft' GROUP BY "origin_id", "item_ref"
      ), "short" AS (
        SELECT w.*, COALESCE(f."pieces", 0) AS "available",
               COALESCE(t."incoming", 0) AS "incoming", COALESCE(t."drafted", 0) AS "drafted"
        FROM "watched" w
        LEFT JOIN "free" f ON f."location_id" = w."location_id" AND f."item_ref" = w."item_ref"
        LEFT JOIN "toward" t ON t."destination_id" = w."location_id" AND t."item_ref" = w."item_ref"
        WHERE COALESCE(f."pieces", 0) + COALESCE(t."incoming", 0) + COALESCE(t."drafted", 0)
              < w."minimum"
        ORDER BY w."item_ref" COLLATE "C", w."location_id" COLLATE "C"
        LIMIT ${NEEDS_MAX + 1}
      )
      SELECT "location_id", "name" AS "location_name", "item_ref", "available",
             "kind" AS "location_kind", "hosted_in_id" AS "host_id",
             "minimum", "target", "incoming", "drafted"
      FROM "short"
      UNION ALL
      SELECT l."id", l."name", f."item_ref", f."pieces" - COALESCE(o."pieces", 0),
             NULL, NULL, NULL, NULL, NULL, NULL
      FROM "folie_shop"."stock_location" l
      JOIN "free" f ON f."location_id" = l."id"
      LEFT JOIN "leaving" o ON o."origin_id" = l."id" AND o."item_ref" = f."item_ref"
      WHERE l."kind" = 'warehouse' AND l."status" = 'active'
        AND f."item_ref" IN (SELECT "item_ref" FROM "short")
        AND f."pieces" - COALESCE(o."pieces", 0) > 0`;
    return bounded(
      rows.flatMap(shortOf),
      rows.filter((row) => row.location_kind === null).map(offerOf),
    );
  }
}

/** Au-delà de la borne, le dernier article est peut-être coupé en deux : il attend la lecture suivante. */
function bounded(
  short: readonly ShortShelf[],
  offers: readonly WarehouseOffer[],
): ReplenishmentNeeds {
  if (short.length <= NEEDS_MAX) {
    return { short, offers, truncated: false };
  }
  const cut = short.reduce((last, { sku }) => (sku > last ? sku : last), "");
  return { short: short.filter(({ sku }) => sku !== cut), offers, truncated: true };
}

function shortOf(row: NeedRow): readonly ShortShelf[] {
  return row.location_kind === null
    ? []
    : [
        {
          locationId: row.location_id,
          locationName: row.location_name,
          locationKind: row.location_kind,
          hostId: row.host_id,
          sku: row.item_ref,
          minimum: row.minimum ?? 0,
          target: row.target ?? 0,
          available: row.available,
          incoming: row.incoming ?? 0,
          drafted: row.drafted ?? 0,
        },
      ];
}

function offerOf(row: NeedRow): WarehouseOffer {
  return {
    warehouseId: row.location_id,
    warehouseName: row.location_name,
    sku: row.item_ref,
    pieces: row.available,
  };
}
