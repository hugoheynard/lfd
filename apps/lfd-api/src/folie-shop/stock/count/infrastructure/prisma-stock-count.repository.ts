import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import type { CountLine, CountSnapshot } from "../domain/entities/count-state.js";
import { StockCount } from "../domain/entities/stock-count.js";
import { StockCountRepository } from "../domain/ports/stock-count.repository.js";
import { COUNT_PARTS, lineColumns, scopeRefsOf, toSnapshot } from "./stock-count.mapper.js";

/**
 * Adaptateur Prisma du port d'écriture de l'inventaire. `load` verrouille sa
 * ligne (`FOR UPDATE`) jusqu'au `COMMIT` du geste. `save` écrit ses parts
 * d'abord et son état en dernier : la base n'accepte une ligne ou une saisie
 * que pendant le comptage.
 */
@Injectable()
export class PrismaStockCountRepository extends StockCountRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async load(id: string): Promise<StockCount | null> {
    await this.prisma
      .$queryRaw`SELECT "id" FROM "folie_shop"."stock_count" WHERE "id" = ${id} FOR UPDATE`;
    const row = await this.prisma.folieShopStockCount.findUnique({
      where: { id },
      include: COUNT_PARTS,
    });
    return row === null ? null : StockCount.rehydrate(toSnapshot(row));
  }

  async save(count: StockCount): Promise<void> {
    const snapshot = count.toPersistence();
    const { id } = snapshot;
    await this.create(snapshot);
    await this.saveLines(id, snapshot.lines);
    await this.saveEntries(count);
    await this.prisma.folieShopStockCountParticipant.createMany({
      data: snapshot.participants.map((participant) => ({ ...participant, countId: id })),
      skipDuplicates: true,
    });
    await this.prisma.folieShopStockCount.update({
      where: { id },
      data: {
        status: snapshot.status,
        finishedAt: snapshot.finishedAt,
        validatedAt: snapshot.validatedAt,
        cancelledAt: snapshot.cancelledAt,
        approvedBy: snapshot.approvedBy,
        sendBackReason: snapshot.sendBackReason,
        releasedHolders: [...snapshot.releasedHolders],
      },
    });
  }

  /** La ligne de l'inventaire, à sa première écriture seulement. */
  private async create(snapshot: CountSnapshot): Promise<void> {
    const { id, reference, locationId, scope, openedAt } = snapshot;
    if ((await this.prisma.folieShopStockCount.count({ where: { id } })) === 0) {
      await this.prisma.folieShopStockCount.create({
        data: {
          ...{ id, reference, locationId, openedAt },
          scope: scope.kind,
          scopeRefs: scopeRefsOf(scope),
        },
      });
    }
  }

  private async saveLines(countId: string, lines: readonly CountLine[]): Promise<void> {
    const stored = await this.prisma.folieShopStockCountLine.findMany({ where: { countId } });
    const before = new Map(stored.map((row) => [`${row.binId}\u0000${row.itemRef}`, row]));
    const added = lines.filter((line) => !before.has(`${line.binId}\u0000${line.sku}`));
    if (added.length > 0) {
      await this.prisma.folieShopStockCountLine.createMany({
        data: added.map((line) => ({
          ...lineColumns(line),
          countId,
          binId: line.binId,
          itemRef: line.sku,
        })),
      });
    }
    for (const line of lines) {
      const row = before.get(`${line.binId}\u0000${line.sku}`);
      if (row !== undefined && changed(row, line)) {
        await this.prisma.folieShopStockCountLine.update({
          where: { countId_binId_itemRef: { countId, binId: line.binId, itemRef: line.sku } },
          data: lineColumns(line),
        });
      }
    }
  }

  /** Les saisies neuves s'ajoutent ; les lectures écartées se datent. */
  private async saveEntries(count: StockCount): Promise<void> {
    if (count.newEntries.length > 0) {
      await this.prisma.folieShopStockCountEntry.createMany({
        data: count.newEntries.map(({ sku, by, at, ...entry }) => ({
          ...entry,
          countId: count.id,
          itemRef: sku,
          enteredBy: by,
          enteredAt: at,
        })),
      });
    }
    for (const { entryId, at } of count.dismissals) {
      await this.prisma.folieShopStockCountEntry.update({
        where: { countId_entryId: { countId: count.id, entryId } },
        data: { dismissedAt: at },
      });
    }
  }
}

type Measured = Omit<CountLine, "sku" | "binId" | "binCode" | "expected">;

/** Vrai si le comptage de la ligne a changé ; l'attendu, lui, ne change jamais. */
function changed(row: Measured, line: Measured): boolean {
  return (
    row.counted !== line.counted ||
    row.firstBalance !== line.firstBalance ||
    row.lastBalance !== line.lastBalance ||
    row.moved !== line.moved ||
    row.recountReason !== line.recountReason ||
    row.corrections !== line.corrections ||
    row.countedAt?.getTime() !== line.countedAt?.getTime()
  );
}
