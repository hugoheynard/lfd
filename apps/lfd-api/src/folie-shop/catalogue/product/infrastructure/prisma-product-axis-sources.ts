import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { readLocalizedColumn } from "../../../../platform/i18n/localized-text.js";
import { FOLIE_SHOP_LANGUAGES } from "../../shared/domain/localized-text.js";
import {
  ProductAxisSources,
  type ColourFacts,
  type SizeChartFacts,
} from "../domain/ports/product-axis-sources.js";

/** Les grilles et les couleurs du référentiel, vues par le produit ; supprimées comprises. */
@Injectable()
export class PrismaProductAxisSources extends ProductAxisSources {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async sizeChart(id: string): Promise<SizeChartFacts | null> {
    const row = await this.prisma.folieShopSizeChart.findUnique({
      where: { id },
      select: {
        id: true,
        name: true,
        status: true,
        sizes: { select: { id: true, code: true, retired: true }, orderBy: { position: "asc" } },
      },
    });
    if (row === null) {
      return null;
    }
    return {
      id: row.id,
      name: readLocalizedColumn(FOLIE_SHOP_LANGUAGES, row.name, "folie_shop.size_chart.name").fr,
      status: row.status,
      sizes: row.sizes,
    };
  }

  async colours(ids: readonly string[]): Promise<readonly ColourFacts[]> {
    const rows = await this.prisma.folieShopColour.findMany({
      where: { id: { in: [...ids] } },
      select: { id: true, name: true, status: true },
    });
    return rows.map((row) => ({
      id: row.id,
      name: readLocalizedColumn(FOLIE_SHOP_LANGUAGES, row.name, "folie_shop.colour.name").fr,
      status: row.status,
    }));
  }
}
