import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { OfferedTickets, type HeldOffers } from "../domain/ports/offered-tickets.js";

/**
 * Le verrou consultatif sur l'événement, puis le compte. Haché par Postgres
 * comme celui de l'adresse (`PrismaAddressTickets`) : deux événements qui
 * tomberaient sur la même clé ne font que s'attendre.
 *
 * Un billet entré reste donné (`plan-e3.md`, § 6.3). Un billet offert reporté est
 * annulé, et son réémis — qui porte l'offre racine, pas `offer_id` — le remplace
 * au compte : un report ne rend pas de place au quota.
 */
@Injectable()
export class PrismaOfferedTickets extends OfferedTickets {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async heldUnderLock(
    legalEntityId: string,
    eventId: string,
    staffUserId: string,
  ): Promise<HeldOffers> {
    const key = `folie_event.ticket_offer:${eventId}`;
    await this.prisma.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
    const [held] = await this.prisma.$queryRaw<readonly HeldOffers[]>`
      SELECT count(*)::int AS "total",
             (count(*) FILTER (WHERE o."offered_by" = ${staffUserId}))::int AS "byStaff"
        FROM "folie_event"."ticket" t
        JOIN "folie_event"."ticket_offer" o
          ON o."id" = COALESCE(t."offer_id", t."reissued_offer_id")
         AND o."legal_entity_id" = t."legal_entity_id"
       WHERE t."event_id" = ${eventId} AND t."legal_entity_id" = ${legalEntityId}
         AND t."state" IN ('valid', 'used')`;
    return held ?? { total: 0, byStaff: 0 };
  }
}
