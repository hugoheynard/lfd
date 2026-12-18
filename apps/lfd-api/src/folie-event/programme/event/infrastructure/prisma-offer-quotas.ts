import { Injectable } from "@nestjs/common";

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
      select: { id: true, legalEntityId: true, offerQuota: true },
    });
    return row === null
      ? null
      : { eventId: row.id, legalEntityId: row.legalEntityId, offerQuota: row.offerQuota };
  }
}
