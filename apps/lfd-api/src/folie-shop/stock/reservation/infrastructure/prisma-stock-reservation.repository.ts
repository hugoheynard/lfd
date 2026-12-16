import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import type {
  StockReservation,
  StockReservationHolder,
} from "../domain/entities/stock-reservation.js";
import { byReservationLockOrder } from "../application/reservation-support.js";
import {
  type AllocationKey,
  type ReservationAudience,
  StockReservationRepository,
} from "../domain/ports/stock-reservation.repository.js";
import { toDomain } from "./stock-reservation.mapper.js";

/**
 * Adaptateur Prisma des réservations.
 *
 * La pose et la fin sont chacune UNE instruction qui touche une ligne ou
 * aucune : le réservé monte seulement si le disponible le permet, et baisse
 * seulement si la réservation était encore `live`. Le refus se lit au nombre
 * de lignes touchées, jamais à une lecture faite avant. Les `CHECK` de
 * `stock_allocation` et le déclencheur de `stock_reservation` tiennent la
 * même règle en dernier.
 *
 * Le stock de sécurité d'une boutique (§ 7.4) se relit DANS cette instruction :
 * son réglage vaut aussitôt pour chaque article, y compris celui qui n'a encore
 * aucune pièce ici.
 */
@Injectable()
export class PrismaStockReservationRepository extends StockReservationRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async liveOf(holder: StockReservationHolder): Promise<readonly StockReservation[]> {
    const rows = await this.prisma.folieShopStockReservation.findMany({
      where: { holderType: holder.type, holderId: holder.id, state: "live" },
    });
    // Trié ici, par code : la collation de la base range autrement les SKU à
    // tirets, et la pose prendrait ses verrous dans un autre ordre.
    return rows.map(toDomain).sort(byReservationLockOrder);
  }

  async dueAt(key: AllocationKey, now: Date): Promise<readonly StockReservation[]> {
    const rows = await this.prisma.folieShopStockReservation.findMany({
      where: {
        locationId: key.locationId,
        itemRef: key.itemRef,
        lotRef: key.lotRef,
        state: "live",
        expiresAt: { lte: now },
      },
      orderBy: { id: "asc" },
    });
    return rows.map(toDomain);
  }

  async load(id: string): Promise<StockReservation | null> {
    const row = await this.prisma.folieShopStockReservation.findUnique({ where: { id } });
    return row === null ? null : toDomain(row);
  }

  async place(
    reservation: StockReservation,
    audience: ReservationAudience,
  ): Promise<number | null> {
    const { locationId, itemRef, lotRef, quantity } = reservation.toPersistence();
    const withSafety = audience === "web";
    const reserved = await this.prisma.$executeRaw`
      UPDATE "folie_shop"."stock_allocation" SET "reserved" = "reserved" + ${quantity}
      WHERE "location_id" = ${locationId} AND "item_ref" = ${itemRef} AND "lot_ref" = ${lotRef}
        AND "on_hand" - "reserved" - (CASE WHEN ${withSafety} THEN GREATEST("web_safety", COALESCE((
              SELECT "safety_stock" FROM "folie_shop"."stock_web_source"
              WHERE "location_id" = ${locationId}
            ), 0)) ELSE 0 END) >= ${quantity}`;
    if (reserved === 0) {
      return this.available({ locationId, itemRef, lotRef }, withSafety);
    }
    const snapshot = reservation.toPersistence();
    await this.prisma.folieShopStockReservation.create({
      data: {
        id: snapshot.id,
        holderType: snapshot.holder.type,
        holderId: snapshot.holder.id,
        locationId,
        itemRef,
        lotRef,
        quantity,
        expiresAt: snapshot.expiresAt,
        state: snapshot.state,
        placedAt: snapshot.placedAt,
        endedAt: snapshot.endedAt,
      },
    });
    return null;
  }

  async settle(reservation: StockReservation): Promise<boolean> {
    const { id, state, endedAt } = reservation.toPersistence();
    const touched = await this.prisma.$executeRaw`
      WITH "ended" AS (
        UPDATE "folie_shop"."stock_reservation"
        SET "state" = ${state}::"folie_shop"."stock_reservation_state", "ended_at" = ${endedAt}
        WHERE "id" = ${id} AND "state" = 'live'
        RETURNING "location_id", "item_ref", "lot_ref", "quantity"
      )
      UPDATE "folie_shop"."stock_allocation" AS "allocation"
      SET "reserved" = "allocation"."reserved" - "ended"."quantity"
      FROM "ended"
      WHERE "allocation"."location_id" = "ended"."location_id"
        AND "allocation"."item_ref" = "ended"."item_ref"
        AND "allocation"."lot_ref" = "ended"."lot_ref"`;
    return touched === 1;
  }

  private async available(key: AllocationKey, withSafety: boolean): Promise<number> {
    const row = await this.prisma.folieShopStockAllocation.findUnique({
      where: {
        locationId_itemRef_lotRef: {
          locationId: key.locationId,
          itemRef: key.itemRef,
          lotRef: key.lotRef,
        },
      },
    });
    if (row === null) {
      return 0;
    }
    return row.onHand - row.reserved - (withSafety ? await this.safetyOf(row) : 0);
  }

  private async safetyOf(row: {
    readonly locationId: string;
    readonly webSafety: number;
  }): Promise<number> {
    const source = await this.prisma.folieShopStockWebSource.findUnique({
      where: { locationId: row.locationId },
      select: { safetyStock: true },
    });
    return Math.max(row.webSafety, source?.safetyStock ?? 0);
  }
}
