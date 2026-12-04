import type { DeliveryWindowSource } from "@lfd/contracts";
import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { DeliveryZoneWindowSourcesReader } from "../domain/ports/delivery-zone-window-sources.reader.js";

/** Lecture Prisma de la source des fenêtres de toutes les zones : une requête. */
@Injectable()
export class PrismaDeliveryZoneWindowSourcesReader extends DeliveryZoneWindowSourcesReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async all(): Promise<ReadonlyMap<string, DeliveryWindowSource>> {
    const rows = await this.prisma.deliveryZone.findMany({
      select: { id: true, windowSource: true },
    });
    return new Map(rows.map((row) => [row.id, row.windowSource]));
  }
}
