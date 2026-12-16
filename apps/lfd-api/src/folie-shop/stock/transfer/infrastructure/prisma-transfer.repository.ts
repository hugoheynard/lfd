import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { Clock } from "../../../../platform/time/clock.js";
import { Transfer } from "../domain/entities/transfer.js";
import type {
  ArrivalCount,
  TransferLine,
  TransferPick,
  TransferSnapshot,
} from "../domain/entities/transfer-state.js";
import { TransferRepository } from "../domain/ports/transfer.repository.js";
import { changedPicks } from "./pick-changes.js";
import { dateColumnOf, toSnapshot, TRANSFER_PARTS } from "./transfer.mapper.js";

/**
 * Adaptateur Prisma du port d'écriture du transfert. `load` verrouille sa
 * ligne (`FOR UPDATE`) jusqu'au `COMMIT` du geste. `save` écrit ses parts
 * d'abord et son état en dernier : la base n'accepte chaque part que dans
 * l'état où elle se saisit.
 */
@Injectable()
export class PrismaTransferRepository extends TransferRepository {
  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: Clock,
  ) {
    super();
  }

  async load(id: string): Promise<Transfer | null> {
    await this.prisma
      .$queryRaw`SELECT "id" FROM "folie_shop"."stock_transfer" WHERE "id" = ${id} FOR UPDATE`;
    const row = await this.prisma.folieShopStockTransfer.findUnique({
      where: { id },
      include: TRANSFER_PARTS,
    });
    return row === null ? null : Transfer.rehydrate(toSnapshot(row));
  }

  async save(transfer: Transfer): Promise<void> {
    const snapshot = transfer.toPersistence();
    const { id } = snapshot;
    await this.create(snapshot);
    await this.saveLines(id, snapshot.lines);
    await this.datePicks(snapshot);
    await this.savePicks(id, snapshot.picks);
    await this.saveCounts(id, snapshot.counts);
    await this.saveScans(transfer);
    await this.prisma.folieShopStockTransfer.update({
      where: { id },
      data: {
        status: snapshot.status,
        expectedArrivalOn: dateColumnOf(snapshot.expectedArrivalOn),
        receivingBinId: snapshot.receivingBinId,
        preparedAt: snapshot.preparedAt,
        shippedAt: snapshot.shippedAt,
        receivedAt: snapshot.receivedAt,
        cancelledAt: snapshot.cancelledAt,
      },
    });
  }

  /** La ligne du transfert, à sa première écriture seulement : un brouillon. */
  private async create(snapshot: TransferSnapshot): Promise<void> {
    const { id, reference, originId, destinationId, draftedAt } = snapshot;
    const known = await this.prisma.folieShopStockTransfer.count({ where: { id } });
    if (known === 0) {
      await this.prisma.folieShopStockTransfer.create({
        data: { id, reference, originId, destinationId, draftedAt },
      });
    }
  }

  private async saveLines(transferId: string, lines: readonly TransferLine[]): Promise<void> {
    const stored = await this.prisma.folieShopStockTransferLine.findMany({ where: { transferId } });
    const kept = new Set(lines.map((line) => line.sku));
    const gone = stored.filter((row) => !kept.has(row.itemRef)).map((row) => row.itemRef);
    if (gone.length > 0) {
      await this.prisma.folieShopStockTransferLine.deleteMany({
        where: { transferId, itemRef: { in: gone } },
      });
    }
    const before = new Map(stored.map((row) => [row.itemRef, row]));
    let position = Math.max(0, ...stored.map((row) => row.position));
    const added = lines
      .filter((line) => !before.has(line.sku))
      .map(({ sku, ...line }) => ({
        ...line,
        transferId,
        itemRef: sku,
        position: (position += 1),
      }));
    if (added.length > 0) {
      await this.prisma.folieShopStockTransferLine.createMany({ data: added });
    }
    for (const { sku, quantity, received, lost, lossReason } of lines) {
      const row = before.get(sku);
      if (row !== undefined && (row.quantity !== quantity || row.received !== received)) {
        await this.prisma.folieShopStockTransferLine.update({
          where: { transferId_itemRef: { transferId, itemRef: sku } },
          data: { quantity, received, lost, lossReason },
        });
      }
    }
  }

  /** Date chaque étagère où le carton a pris ou rendu des pièces : le registre ne le dira pas. */
  private async datePicks(after: TransferSnapshot): Promise<void> {
    const before = await this.prisma.folieShopStockTransfer.findUniqueOrThrow({
      where: { id: after.id },
      select: { status: true, picks: { select: { binId: true, itemRef: true, quantity: true } } },
    });
    const changed = changedPicks(
      {
        status: before.status,
        picks: before.picks.map(({ itemRef, ...pick }) => ({ ...pick, sku: itemRef })),
      },
      after,
    );
    if (changed.length > 0) {
      const changedAt = this.clock.now();
      await this.prisma.folieShopStockPickChange.createMany({
        data: changed.map(({ binId, sku }) => ({
          ...{ transferId: after.id, binId, changedAt },
          itemRef: sku,
        })),
        skipDuplicates: true,
      });
    }
  }

  private async savePicks(transferId: string, picks: readonly TransferPick[]): Promise<void> {
    const stored = await this.prisma.folieShopStockTransferPick.findMany({ where: { transferId } });
    for (const { binId, itemRef } of stored) {
      if (!picks.some((pick) => pick.binId === binId && pick.sku === itemRef)) {
        await this.prisma.folieShopStockTransferPick.delete({
          where: { transferId_binId_itemRef: { transferId, binId, itemRef } },
        });
      }
    }
    for (const { binId, sku, quantity } of picks) {
      const row = stored.find((known) => known.binId === binId && known.itemRef === sku);
      if (row?.quantity !== quantity) {
        await this.prisma.folieShopStockTransferPick.upsert({
          where: { transferId_binId_itemRef: { transferId, binId, itemRef: sku } },
          create: { transferId, binId, itemRef: sku, quantity },
          update: { quantity },
        });
      }
    }
  }

  private async saveCounts(transferId: string, counts: readonly ArrivalCount[]): Promise<void> {
    const stored = await this.prisma.folieShopStockTransferCount.findMany({
      where: { transferId },
    });
    const before = new Map(stored.map((row) => [row.itemRef, row.counted]));
    for (const { sku, counted } of counts) {
      if (before.get(sku) !== counted) {
        await this.prisma.folieShopStockTransferCount.upsert({
          where: { transferId_itemRef: { transferId, itemRef: sku } },
          create: { transferId, itemRef: sku, counted },
          update: { counted },
        });
      }
    }
  }

  /** Les lectures neuves s'ajoutent ; les écartées se datent. */
  private async saveScans(transfer: Transfer): Promise<void> {
    if (transfer.newScans.length > 0) {
      await this.prisma.folieShopStockTransferScan.createMany({
        data: transfer.newScans.map(({ sku, ...scan }) => ({
          ...scan,
          transferId: transfer.id,
          itemRef: sku,
        })),
      });
    }
    for (const { phase, scanId, at } of transfer.dismissals) {
      await this.prisma.folieShopStockTransferScan.update({
        where: {
          transferId_phase_scanId: { transferId: transfer.id, phase, scanId },
        },
        data: { dismissedAt: at },
      });
    }
  }
}
