import { Injectable } from "@nestjs/common";

import { Prisma } from "../../../../platform/database/client/client.js";
import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { Clock } from "../../../../platform/time/clock.js";
import {
  StockOnHandReader,
  type StockHolderKind,
  type StockOnHand,
} from "../../channels/stock-on-hand.reader.js";
import { LocationStockReader } from "../domain/ports/location-stock.reader.js";

interface OnHandRow {
  readonly item_ref: string;
  readonly location_id: string;
  readonly location_name: string;
  readonly location_kind: StockHolderKind;
  readonly on_hand: number;
  readonly reserved: number;
}

/** La lecture publiée : une requête, quel que soit le lot. */
@Injectable()
export class PrismaStockOnHandReader extends StockOnHandReader {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
  ) {
    super();
  }

  async onHandOf(skus: readonly string[]): Promise<ReadonlyMap<string, readonly StockOnHand[]>> {
    const bySku = new Map<string, StockOnHand[]>();
    if (skus.length === 0) {
      return bySku;
    }
    const filter = Prisma.sql`a."item_ref" IN (${Prisma.join([...skus])})`;
    for (const stock of await readOnHand(this.prisma, filter, this.clock.now())) {
      bySku.set(stock.sku, [...(bySku.get(stock.sku) ?? []), stock]);
    }
    return bySku;
  }
}

/** Le même calcul, pour un emplacement entier. */
@Injectable()
export class PrismaLocationStockReader extends LocationStockReader {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
  ) {
    super();
  }

  at(locationId: string): Promise<readonly StockOnHand[]> {
    return readOnHand(this.prisma, Prisma.sql`a."location_id" = ${locationId}`, this.clock.now());
  }
}

/**
 * Le solde, moins le réservé des réservations échues : en une seule requête,
 * pour que le balayage ne puisse pas passer entre les deux et faire compter
 * deux fois la même échéance.
 */
async function readOnHand(
  prisma: PrismaService,
  filter: Prisma.Sql,
  now: Date,
): Promise<readonly StockOnHand[]> {
  const rows = await prisma.$queryRaw<OnHandRow[]>`
    SELECT a."item_ref", a."location_id", l."name" AS "location_name", l."kind"::text AS "location_kind",
           SUM(a."on_hand")::int AS "on_hand",
           SUM(a."reserved" - COALESCE((
             SELECT SUM(r."quantity") FROM "folie_shop"."stock_reservation" r
             WHERE r."location_id" = a."location_id" AND r."item_ref" = a."item_ref"
               AND r."lot_ref" = a."lot_ref" AND r."state" = 'live' AND r."expires_at" <= ${now}
           ), 0))::int AS "reserved"
    FROM "folie_shop"."stock_allocation" a
    JOIN "folie_shop"."stock_location" l ON l."id" = a."location_id"
    WHERE ${filter} AND a."on_hand" > 0
    GROUP BY a."item_ref", a."location_id", l."name", l."kind"
    ORDER BY a."item_ref", l."name", a."location_id"`;
  return rows.map((row) => ({
    sku: row.item_ref,
    locationId: row.location_id,
    locationName: row.location_name,
    locationKind: row.location_kind,
    onHand: row.on_hand,
    reserved: row.reserved,
    available: row.on_hand - row.reserved,
  }));
}
