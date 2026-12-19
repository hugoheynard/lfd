import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { OfferedTickets } from "../domain/ports/offered-tickets.js";

/**
 * Les offerts qui comptent au quota : un billet entré reste donné (`plan-e3.md`,
 * § 6.3). Un billet offert reporté est annulé, et son réémis — qui porte
 * l'offre racine, pas `offer_id` — le remplace au compte : un report ne rend
 * pas de place au quota.
 */
const GIVEN_STATES = ["valid", "used"];

/**
 * Le verrou consultatif sur l'événement, puis le compte. Haché par Postgres
 * comme celui de l'adresse (`PrismaAddressTickets`) : deux événements qui
 * tomberaient sur la même clé ne font que s'attendre.
 */
@Injectable()
export class PrismaOfferedTickets extends OfferedTickets {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async heldUnderLock(legalEntityId: string, eventId: string): Promise<number> {
    const key = `folie_event.ticket_offer:${eventId}`;
    await this.prisma.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
    return this.prisma.folieEventTicket.count({
      where: {
        legalEntityId,
        eventId,
        OR: [{ offerId: { not: null } }, { reissuedOfferId: { not: null } }],
        state: { in: GIVEN_STATES },
      },
    });
  }
}
