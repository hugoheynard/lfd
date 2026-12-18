import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { AddressTickets } from "../domain/ports/address-tickets.js";

/**
 * Le verrou consultatif sur `(séance, adresse)`, puis le compte. La clé du
 * verrou est hachée par Postgres (`hashtextextended`) : deux couples
 * différents peuvent rarement tomber sur la même, et ne font alors que
 * s'attendre — jamais se mélanger.
 */
@Injectable()
export class PrismaAddressTickets extends AddressTickets {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async heldUnderLock(
    legalEntityId: string,
    sessionId: string,
    email: string,
  ): Promise<ReadonlyMap<string, number>> {
    const key = `folie_event.registration:${sessionId}:${email}`;
    await this.prisma.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
    const held = await this.prisma.folieEventTicket.groupBy({
      by: ["ticketTypeId"],
      where: { legalEntityId, sessionId, holderEmail: email, state: "valid" },
      _count: { _all: true },
    });
    return new Map(held.map((group) => [group.ticketTypeId, group._count._all]));
  }
}
