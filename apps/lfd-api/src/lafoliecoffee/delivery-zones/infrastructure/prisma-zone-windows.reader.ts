import { weekdayOfDate } from "@lfd/contracts";
import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../platform/database/prisma.service.js";
import {
  COMMERCIAL_ZONE_WINDOWS,
  type ZoneWindowsOfDay,
  ZoneWindowsReader,
} from "../../orders/domain/ports/zone-windows.reader.js";
import { DeliveryZoneWindowRule } from "../domain/delivery-zone-window-rule.js";
import { windowsOf } from "../domain/zone-windows.js";
import { WINDOW_RULE_SELECT, weekdayOfColumn } from "./delivery-zone-window-rows.js";

/**
 * L'adaptateur de `ZoneWindowsReader` (commandes) : la source de la zone et,
 * quand elle est générée, les deux rendus de sa grille pour le jour servi —
 * par {@link windowsOf}, la règle même que l'écran des réglages prévisualise.
 *
 * Une zone commerciale ne lit pas ses règles : elles restent en base pour un
 * retour (D3), et ne disent rien à la passation. Une zone introuvable (retirée
 * entre le chargement de la route et ce geste) se lit comme
 * commerciale : la route a déjà jugé la zone.
 */
@Injectable()
export class PrismaZoneWindowsReader extends ZoneWindowsReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async forZone(zoneId: string, day: string | null): Promise<ZoneWindowsOfDay> {
    const zone = await this.prisma.deliveryZone.findUnique({
      where: { id: zoneId },
      select: {
        windowSource: true,
        windowRules: { select: WINDOW_RULE_SELECT },
      },
    });
    if (zone === null || zone.windowSource !== "generated") {
      return COMMERCIAL_ZONE_WINDOWS;
    }
    const rules = zone.windowRules.map((row) =>
      DeliveryZoneWindowRule.of({ ...row, weekday: weekdayOfColumn(row.weekday) }),
    );
    const weekday = day === null ? null : weekdayOfDate(day);
    const slots = windowsOf(rules, weekday, "slot");
    const deadlines = windowsOf(rules, weekday, "deadline");
    return {
      source: "generated",
      slots: slots.mode === "slot" ? slots.slots : [],
      deadlines: deadlines.mode === "deadline" ? deadlines.deadlines : [],
    };
  }
}
