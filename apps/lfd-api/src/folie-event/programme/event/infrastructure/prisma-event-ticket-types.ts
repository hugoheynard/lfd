import { Injectable } from "@nestjs/common";

import { readLocalizedColumn } from "../../../../platform/i18n/localized-text.js";
import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { EventTicketTypes, type EventTicketTypeIds } from "../../channels/event-ticket-types.js";
import { FOLIE_EVENT_LANGUAGES } from "../../shared/domain/localized-text.js";

@Injectable()
export class PrismaEventTicketTypes extends EventTicketTypes {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async of(eventId: string, legalEntityIds: readonly string[]): Promise<EventTicketTypeIds | null> {
    const row = await this.prisma.folieEventEvent.findFirst({
      where: { id: eventId, legalEntityId: { in: [...legalEntityIds] } },
      select: {
        id: true,
        legalEntityId: true,
        number: true,
        ticketTypes: {
          where: { archivedAt: null },
          select: {
            id: true,
            name: true,
            priceCents: true,
            floorCents: true,
            priceSteps: { where: { archivedAt: null }, select: { priceCents: true } },
          },
          orderBy: { position: "asc" },
        },
      },
    });
    return row === null
      ? null
      : {
          eventId: row.id,
          legalEntityId: row.legalEntityId,
          number: row.number,
          ticketTypes: row.ticketTypes.map((type) => ({
            id: type.id,
            name: readLocalizedColumn(
              FOLIE_EVENT_LANGUAGES,
              type.name,
              "folie_event.ticket_type.name",
            ).fr,
            lowestPriceCents: Math.min(
              type.priceCents,
              ...type.priceSteps.map(({ priceCents }) => priceCents),
            ),
            floorCents: type.floorCents,
          })),
        };
  }
}
