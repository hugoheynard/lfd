import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../../platform/database/prisma.service.js";
import type { ListedReferenceStatus } from "../../../shared/domain/reference-status.js";
import { SizeChartReader, type SizeChartView } from "../domain/ports/size-chart.reader.js";
import { toView, WITH_SIZES } from "./size-chart.mapper.js";

/**
 * Adaptateur Prisma du port de lecture des grilles. Le statut est dans le
 * `where` : une grille supprimée ne sort jamais d'ici.
 */
@Injectable()
export class PrismaSizeChartReader extends SizeChartReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async list(status: ListedReferenceStatus): Promise<readonly SizeChartView[]> {
    const rows = await this.prisma.folieShopSizeChart.findMany({
      where: { status },
      include: WITH_SIZES,
    });
    // Par nom français : une colonne `jsonb` ne se trie pas proprement en SQL,
    // et une liste de grilles tient en quelques lignes.
    return rows.map(toView).sort((a, b) => a.name.fr.localeCompare(b.name.fr, "fr"));
  }

  async one(id: string): Promise<SizeChartView | null> {
    const row = await this.prisma.folieShopSizeChart.findFirst({
      where: { id, status: { not: "deleted" } },
      include: WITH_SIZES,
    });
    return row === null ? null : toView(row);
  }
}
