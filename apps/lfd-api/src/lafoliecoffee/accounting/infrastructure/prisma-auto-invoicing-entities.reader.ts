import { Injectable } from "@nestjs/common";

import { EntitiesInService } from "../../../legal-entities/channels/readings/entities-in-service.js";
import { PrismaService } from "../../../platform/database/prisma.service.js";
import { AutoInvoicingEntitiesReader } from "../domain/ports/auto-invoicing-entities.reader.js";

/**
 * Les entités vivantes dont l'émission automatique est allumée : le réglage
 * dans `entity_invoicing_settings`, « en service » lu au canal de la société
 * (`EntitiesInService`) — jamais `legal_entities` en direct.
 */
@Injectable()
export class PrismaAutoInvoicingEntitiesReader extends AutoInvoicingEntitiesReader {
  constructor(
    private readonly prisma: PrismaService,
    private readonly inService: EntitiesInService,
  ) {
    super();
  }

  async enabled(): Promise<ReadonlyMap<string, Date>> {
    const settings = await this.prisma.entityInvoicingSettings.findMany({
      where: { autoInvoicingSince: { not: null } },
      orderBy: { legalEntityId: "asc" },
      select: { legalEntityId: true, autoInvoicingSince: true },
    });
    if (settings.length === 0) {
      return new Map();
    }
    const alive = new Set((await this.inService.list()).map((entity) => entity.id));
    const enabled = new Map<string, Date>();
    for (const { legalEntityId, autoInvoicingSince } of settings) {
      if (autoInvoicingSince !== null && alive.has(legalEntityId)) {
        enabled.set(legalEntityId, autoInvoicingSince);
      }
    }
    return enabled;
  }
}
