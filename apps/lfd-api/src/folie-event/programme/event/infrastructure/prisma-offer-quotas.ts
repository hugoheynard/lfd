import { Injectable } from "@nestjs/common";

import { readLocalizedColumn } from "../../../../platform/i18n/localized-text.js";
import { FOLIE_EVENT_LANGUAGES } from "../../shared/domain/localized-text.js";
import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { OfferQuotas, type EventOfferQuota } from "../../channels/offer-quotas.js";

@Injectable()
export class PrismaOfferQuotas extends OfferQuotas {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async of(eventId: string, legalEntityIds: readonly string[]): Promise<EventOfferQuota | null> {
    const row = await this.prisma.folieEventEvent.findFirst({
      where: { id: eventId, legalEntityId: { in: [...legalEntityIds] } },
      select: { id: true, legalEntityId: true, title: true, offerQuota: true },
    });
    return row === null
      ? null
      : {
          eventId: row.id,
          legalEntityId: row.legalEntityId,
          title: readLocalizedColumn(FOLIE_EVENT_LANGUAGES, row.title, "folie_event.event.title")
            .fr,
          offerQuota: row.offerQuota,
        };
  }
}
