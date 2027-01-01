import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { EventNotices, type EventNotice } from "../../channels/event-notices.js";
import { readEntryRules } from "./entry-columns.js";
import { readPartnerLogos } from "./partner-logo-column.js";
import { shownPosterColor, THEME_COLOR } from "./poster-color-column.js";

@Injectable()
export class PrismaEventNotices extends EventNotices {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async of(eventId: string): Promise<EventNotice | null> {
    const row = await this.prisma.folieEventEvent.findUnique({
      where: { id: eventId },
      select: {
        minimumAge: true,
        entryConditions: true,
        partnerLogos: true,
        posterColor: true,
        theme: THEME_COLOR,
      },
    });
    return row === null
      ? null
      : {
          ...readEntryRules(row, "event"),
          partnerLogos: readPartnerLogos(row.partnerLogos),
          posterColor: shownPosterColor(row),
        };
  }
}
