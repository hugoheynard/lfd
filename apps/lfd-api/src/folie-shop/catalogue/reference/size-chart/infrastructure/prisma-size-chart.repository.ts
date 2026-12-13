import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../../platform/database/prisma.service.js";
import type { SizeChart } from "../domain/entities/size-chart.js";
import { SizeChartRepository } from "../domain/ports/size-chart.repository.js";
import { chartColumns, sizeColumns, toDomain, WITH_SIZES } from "./size-chart.mapper.js";

/**
 * Adaptateur Prisma du port d'écriture de la grille.
 *
 * `save` écrit la grille ENTIÈRE, telle que `toPersistence()` la rend : la
 * ligne de la grille, puis chaque taille par son identifiant. Rien n'est
 * jamais supprimé — l'agrégat ne retire pas une taille, il la marque.
 * Appelé dans l'unité de travail du geste : les tailles et le fait partent
 * ensemble.
 */
@Injectable()
export class PrismaSizeChartRepository extends SizeChartRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async load(id: string): Promise<SizeChart | null> {
    const row = await this.prisma.folieShopSizeChart.findUnique({
      where: { id },
      include: WITH_SIZES,
    });
    return row === null ? null : toDomain(row);
  }

  async save(chart: SizeChart): Promise<void> {
    const snapshot = chart.toPersistence();
    const columns = chartColumns(snapshot);
    await this.prisma.folieShopSizeChart.upsert({
      where: { id: snapshot.id },
      create: { id: snapshot.id, ...columns },
      update: columns,
    });
    for (const [position, size] of snapshot.sizes.entries()) {
      const sizeRow = sizeColumns(size, position);
      await this.prisma.folieShopSize.upsert({
        where: { id: size.id },
        create: { id: size.id, sizeChartId: snapshot.id, ...sizeRow },
        update: sizeRow,
      });
    }
  }
}
