import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import {
  AutoCollectionEntitiesReader,
  type AutoCollectionEntity,
} from "../domain/ports/auto-collection-entities.reader.js";

/**
 * Les entités vivantes dont la constitution automatique est activée : le
 * réglage dans `entity_collection_settings`, le nom et « en service » dans la
 * société.
 */
@Injectable()
export class PrismaAutoCollectionEntitiesReader extends AutoCollectionEntitiesReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async enabled(): Promise<readonly AutoCollectionEntity[]> {
    const settings = await this.prisma.entityCollectionSettings.findMany({
      where: { autoCollectionEnabled: true },
      orderBy: { legalEntityId: "asc" },
      select: { legalEntityId: true, autoCollectionDelayHours: true },
    });
    const alive = await this.prisma.legalEntity.findMany({
      where: { id: { in: settings.map((row) => row.legalEntityId) }, archivedAt: null },
      select: { id: true, name: true },
    });
    const nameOf = new Map(alive.map((row) => [row.id, row.name]));
    return settings.flatMap((row) => {
      const name = nameOf.get(row.legalEntityId);
      return name === undefined
        ? []
        : [
            {
              legalEntityId: row.legalEntityId,
              name,
              autoCollectionDelayHours: row.autoCollectionDelayHours,
            },
          ];
    });
  }
}
