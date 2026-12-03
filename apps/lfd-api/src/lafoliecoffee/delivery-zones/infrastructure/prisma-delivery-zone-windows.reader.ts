import type { DeliveryZoneWindowsView } from "@lfd/contracts";
import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { DeliveryZoneWindowsReader } from "../domain/ports/delivery-zone-windows.reader.js";
import { WINDOW_RULE_SELECT, weekdayOfColumn } from "./delivery-zone-window-rows.js";

/** Lecture Prisma de la grille d'une zone : une requête, la zone et ses règles. */
@Injectable()
export class PrismaDeliveryZoneWindowsReader extends DeliveryZoneWindowsReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async read(zoneId: string): Promise<DeliveryZoneWindowsView | null> {
    const zone = await this.prisma.deliveryZone.findUnique({
      where: { id: zoneId },
      select: {
        windowSource: true,
        windowRules: {
          orderBy: [{ weekday: "asc" }, { startTime: "asc" }],
          select: WINDOW_RULE_SELECT,
        },
      },
    });
    if (zone === null) {
      return null;
    }
    return {
      zoneId,
      source: zone.windowSource,
      rules: zone.windowRules.map((rule) => ({ ...rule, weekday: weekdayOfColumn(rule.weekday) })),
    };
  }
}
