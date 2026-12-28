import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import {
  OpenSessions,
  type OpenSession,
  type OpenSessionStatus,
} from "../../channels/open-sessions.js";
import type { EventStatus } from "../domain/entities/event-lifecycle.js";
import { salesEndAt } from "../domain/value-objects/late-sales.js";
import { toSnapshot, WITH_PARTS } from "./event.mapper.js";

/**
 * Prend l'événement **en partage** avant de le lire : des inscriptions
 * simultanées ne s'attendent pas entre elles, mais attendent un geste de
 * l'équipe, qui le prend en exclusif (`PrismaEventRepository.load`).
 */
@Injectable()
export class PrismaOpenSessions extends OpenSessions {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async of(sessionId: string): Promise<OpenSession | null> {
    const [owner] = await this.prisma.$queryRaw<readonly { event_id: string }[]>`
      SELECT "event_id" FROM "folie_event"."session" WHERE "id" = ${sessionId}`;
    if (owner === undefined) {
      return null;
    }
    await this.prisma.$queryRaw`
      SELECT "id" FROM "folie_event"."event" WHERE "id" = ${owner.event_id} FOR SHARE`;
    const row = await this.prisma.folieEventEvent.findUnique({
      where: { id: owner.event_id },
      include: WITH_PARTS,
    });
    if (row === null) {
      return null;
    }
    // Relue sous le verrou : la séance a pu être enlevée juste avant.
    const event = toSnapshot(row);
    const session = event.sessions.find(({ id }) => id === sessionId);
    if (session === undefined) {
      return null;
    }
    return {
      eventId: event.id,
      legalEntityId: event.legalEntityId,
      title: event.title,
      status: publicStatus(event.status),
      opensAt: event.opensAt,
      session,
      soldOut: event.soldOut,
      salesEndAt: salesEndAt(event, session),
      ticketTypes: event.ticketTypes,
      venueName: await this.venueNameOf(event.venueId),
      offerQuota: event.offerQuota,
      offerQuotaPerStaff: event.offerQuotaPerStaff,
      payment: {
        vatRate: event.payment.vatRate,
        holdMinutes: event.payment.holdMinutes,
        latePaymentPolicy: event.payment.latePaymentPolicy,
      },
      resale: event.resale,
    };
  }

  private async venueNameOf(venueId: string | null): Promise<string | null> {
    if (venueId === null) {
      return null;
    }
    const venue = await this.prisma.folieEventVenue.findUnique({
      where: { id: venueId },
      select: { name: true },
    });
    return venue?.name ?? null;
  }
}

function publicStatus(status: EventStatus): OpenSessionStatus {
  return status === "published" || status === "paused" ? status : "closed";
}
