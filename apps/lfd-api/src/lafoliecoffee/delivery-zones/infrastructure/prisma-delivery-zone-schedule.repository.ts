import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import { IdGenerator } from "../../../platform/id/id-generator.js";
import { DeliveryZoneSchedule } from "../domain/delivery-zone-schedule.js";
import { DeliveryZoneScheduleRepository } from "../domain/ports/delivery-zone-schedule.repository.js";
import { WINDOW_RULE_SELECT, weekdayOfColumn } from "./delivery-zone-window-rows.js";

/**
 * Adaptateur Prisma de la grille de fenêtres d'une zone. Il ne décide de rien :
 * il traduit l'agrégat en lignes. Les règles n'ont pas d'identité métier — rien
 * ne les référence —, elles sont réécrites en bloc et reçoivent leur
 * identifiant ici.
 */
@Injectable()
export class PrismaDeliveryZoneScheduleRepository extends DeliveryZoneScheduleRepository {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ids: IdGenerator,
  ) {
    super();
  }

  async load(zoneId: string): Promise<DeliveryZoneSchedule | null> {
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
    return DeliveryZoneSchedule.reconstitute({
      zoneId,
      source: zone.windowSource,
      rules: zone.windowRules.map((rule) => ({ ...rule, weekday: weekdayOfColumn(rule.weekday) })),
    });
  }

  async save(schedule: DeliveryZoneSchedule): Promise<void> {
    const state = schedule.toPersistence();
    await this.prisma.$transaction([
      this.prisma.deliveryZone.update({
        where: { id: state.zoneId },
        data: { windowSource: state.source },
      }),
      this.prisma.deliveryZoneWindowRule.deleteMany({ where: { zoneId: state.zoneId } }),
      this.prisma.deliveryZoneWindowRule.createMany({
        data: state.rules.map((rule) => ({
          id: `dzwin_${this.ids.next()}`,
          zoneId: state.zoneId,
          ...rule,
        })),
      }),
    ]);
  }
}
