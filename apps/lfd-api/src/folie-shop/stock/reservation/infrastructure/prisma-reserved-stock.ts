import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { compareCodes } from "../../ledger/domain/services/stock-posting.js";
import type { StockReservation } from "../domain/entities/stock-reservation.js";
import {
  ReservedStock,
  type LockedBalance,
  type StockReservationKey,
} from "../domain/ports/reserved-stock.js";
import { toDomain } from "./stock-reservation.mapper.js";

interface BalanceRow {
  readonly on_hand: number;
  readonly reserved: number;
}

/** Adaptateur SQL : deux `FOR UPDATE` par ligne de solde, dans l'ordre des verrous du stock. */
@Injectable()
export class PrismaReservedStock extends ReservedStock {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async lock(keys: readonly StockReservationKey[]): Promise<readonly LockedBalance[]> {
    const locked: LockedBalance[] = [];
    for (const key of [...keys].sort((a, b) => compareCodes(keyOf(a), keyOf(b)))) {
      const balance = await this.lockOne(key);
      if (balance !== null) {
        locked.push(balance);
      }
    }
    return locked;
  }

  private async lockOne(key: StockReservationKey): Promise<LockedBalance | null> {
    const { locationId, itemRef, lotRef } = key;
    const held = await this.prisma.$queryRaw<{ id: string }[]>`
      SELECT "id" FROM "folie_shop"."stock_reservation"
      WHERE "location_id" = ${locationId} AND "item_ref" = ${itemRef} AND "lot_ref" = ${lotRef}
        AND "state" = 'live'
      ORDER BY "id" FOR UPDATE`;
    const [row] = await this.prisma.$queryRaw<BalanceRow[]>`
      SELECT "on_hand", "reserved" FROM "folie_shop"."stock_allocation"
      WHERE "location_id" = ${locationId} AND "item_ref" = ${itemRef} AND "lot_ref" = ${lotRef}
      FOR UPDATE`;
    if (row === undefined) {
      return null;
    }
    const ids = new Set(held.map(({ id }) => id));
    const live = held.length === 0 ? [] : await this.liveAt([key]);
    return {
      ...{ locationId, itemRef, lotRef },
      onHand: row.on_hand,
      reserved: row.reserved,
      reservations: live.filter((reservation) => ids.has(reservation.id)),
    };
  }

  async liveAt(keys: readonly StockReservationKey[]): Promise<readonly StockReservation[]> {
    const wanted = new Set(keys.map(keyOf));
    const rows = await this.prisma.folieShopStockReservation.findMany({
      where: {
        state: "live",
        itemRef: { in: [...new Set(keys.map((key) => key.itemRef))] },
        locationId: { in: [...new Set(keys.map((key) => key.locationId))] },
      },
    });
    return rows.map(toDomain).filter((reservation) => wanted.has(keyOf(reservation)));
  }
}

function keyOf({ locationId, itemRef, lotRef }: StockReservationKey): string {
  return `${itemRef}\u0000${lotRef}\u0000${locationId}`;
}
