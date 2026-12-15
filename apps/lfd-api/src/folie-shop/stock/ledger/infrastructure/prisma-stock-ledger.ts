import { Injectable } from "@nestjs/common";

import { currentRequestContext } from "../../../../platform/context/request-context.store.js";
import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { staysInLocation } from "../domain/movement-reasons.js";
import { StockLedger, type StockShortage } from "../domain/ports/stock-ledger.js";
import type { StockMovement, StockPostingSource } from "../domain/stock-posting-line.js";

/**
 * Adaptateur Prisma du registre et des soldes.
 *
 * Une entrée crée ou augmente sa ligne de solde (`INSERT … ON CONFLICT`) ;
 * une sortie la baisse par un `UPDATE` conditionnel — sur l'adresse, tant que
 * le physique reste positif, sur l'emplacement, tant qu'il reste au moins le
 * réservé. Zéro ligne touchée : la sortie est refusée, et rien ne se lit
 * avant d'écrire. Les `CHECK` de la base tiennent la même règle en dernier.
 * Une revalorisation ne bouge aucune pièce : elle n'a pas de solde à écrire.
 */
@Injectable()
export class PrismaStockLedger extends StockLedger {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async record(
    source: StockPostingSource,
    movements: readonly StockMovement[],
    occurredAt: Date,
  ): Promise<StockShortage | null> {
    const actor = currentRequestContext()?.actor ?? { type: "system", id: null };
    await this.prisma.folieShopStockMovement.createMany({
      data: movements.map((movement) => ({
        ...movement,
        sourceType: source.type,
        sourceId: source.id,
        occurredAt,
        actorType: actor.type,
        actorId: actor.id,
      })),
    });
    for (const movement of movements.filter(({ delta }) => delta !== 0)) {
      const shortage = movement.delta > 0 ? await this.enter(movement) : await this.leave(movement);
      if (shortage !== null) {
        return shortage;
      }
    }
    return null;
  }

  private async enter(movement: StockMovement): Promise<null> {
    const { locationId, binId, itemRef, lotRef, delta } = movement;
    await this.prisma.$executeRaw`
      INSERT INTO "folie_shop"."stock_level" ("location_id", "bin_id", "item_ref", "lot_ref", "on_hand")
      VALUES (${locationId}, ${binId}, ${itemRef}, ${lotRef}, ${delta})
      ON CONFLICT ("location_id", "bin_id", "item_ref", "lot_ref")
      DO UPDATE SET "on_hand" = "stock_level"."on_hand" + EXCLUDED."on_hand"`;
    if (staysInLocation(movement.reason)) {
      return null;
    }
    await this.prisma.$executeRaw`
      INSERT INTO "folie_shop"."stock_allocation" ("location_id", "item_ref", "lot_ref", "on_hand")
      VALUES (${locationId}, ${itemRef}, ${lotRef}, ${delta})
      ON CONFLICT ("location_id", "item_ref", "lot_ref")
      DO UPDATE SET "on_hand" = "stock_allocation"."on_hand" + EXCLUDED."on_hand"`;
    return null;
  }

  private async leave(movement: StockMovement): Promise<StockShortage | null> {
    const { locationId, binId, itemRef, lotRef, delta } = movement;
    const atBin = await this.prisma.$executeRaw`
      UPDATE "folie_shop"."stock_level" SET "on_hand" = "on_hand" + ${delta}
      WHERE "location_id" = ${locationId} AND "bin_id" = ${binId}
        AND "item_ref" = ${itemRef} AND "lot_ref" = ${lotRef}
        AND "on_hand" + ${delta} >= 0`;
    if (atBin === 0) {
      return { ...this.shortage(movement, await this.binOnHand(movement)), binId };
    }
    if (staysInLocation(movement.reason)) {
      return null;
    }
    const atLocation = await this.prisma.$executeRaw`
      UPDATE "folie_shop"."stock_allocation" SET "on_hand" = "on_hand" + ${delta}
      WHERE "location_id" = ${locationId} AND "item_ref" = ${itemRef} AND "lot_ref" = ${lotRef}
        AND "on_hand" + ${delta} >= "reserved"`;
    if (atLocation === 0) {
      return this.shortage(movement, await this.locationFree(movement));
    }
    return null;
  }

  private async binOnHand(movement: StockMovement): Promise<number> {
    const row = await this.prisma.folieShopStockLevel.findUnique({
      where: {
        locationId_binId_itemRef_lotRef: {
          locationId: movement.locationId,
          binId: movement.binId,
          itemRef: movement.itemRef,
          lotRef: movement.lotRef,
        },
      },
    });
    return row?.onHand ?? 0;
  }

  private async locationFree(movement: StockMovement): Promise<number> {
    const row = await this.prisma.folieShopStockAllocation.findUnique({
      where: {
        locationId_itemRef_lotRef: {
          locationId: movement.locationId,
          itemRef: movement.itemRef,
          lotRef: movement.lotRef,
        },
      },
    });
    return row === null ? 0 : row.onHand - row.reserved;
  }

  private shortage(movement: StockMovement, available: number): StockShortage {
    return { itemRef: movement.itemRef, locationId: movement.locationId, available };
  }
}
