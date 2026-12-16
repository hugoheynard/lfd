import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { WebSource } from "../domain/entities/web-source.js";
import { WebSourceRepository } from "../domain/ports/web-source.repository.js";

@Injectable()
export class PrismaWebSourceRepository extends WebSourceRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async load(locationId: string): Promise<WebSource> {
    const row = await this.prisma.folieShopStockWebSource.findUnique({ where: { locationId } });
    return row === null ? WebSource.closed(locationId) : WebSource.rehydrate(locationId, row);
  }

  async save(source: WebSource): Promise<void> {
    const { pickup, shipping, priority, safetyStock } = source.settings;
    const settings = { pickup, shipping, priority, safetyStock };
    await this.prisma.folieShopStockWebSource.upsert({
      where: { locationId: source.locationId },
      create: { locationId: source.locationId, ...settings },
      update: settings,
    });
  }
}
