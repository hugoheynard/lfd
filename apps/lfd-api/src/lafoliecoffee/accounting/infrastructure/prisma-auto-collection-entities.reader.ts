import { Injectable } from "@nestjs/common";

import { EntitiesInService } from "../../../legal-entities/channels/readings/entities-in-service.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import {
  AutoCollectionEntitiesReader,
  type AutoCollectionEntity,
} from "../domain/ports/auto-collection-entities.reader.js";

/**
 * Les entités vivantes dont la constitution automatique est activée : le
 * réglage dans `entity_collection_settings`, le nom et « en service » lus au
 * canal de la société (`EntitiesInService`).
 */
@Injectable()
export class PrismaAutoCollectionEntitiesReader extends AutoCollectionEntitiesReader {
  constructor(
    private readonly prisma: PrismaService,
    private readonly inService: EntitiesInService,
  ) {
    super();
  }

  async enabled(): Promise<readonly AutoCollectionEntity[]> {
    const settings = await this.prisma.entityCollectionSettings.findMany({
      where: { autoCollectionEnabled: true },
      orderBy: { legalEntityId: "asc" },
      select: { legalEntityId: true, autoCollectionDelayHours: true },
    });
    if (settings.length === 0) {
      return [];
    }
    const alive = await this.inService.list();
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
