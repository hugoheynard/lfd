import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { SelectionOpenings } from "../domain/ports/selection-openings.js";

/**
 * Le verrou consultatif sur `(événement, IP)`, puis le compte, sur l'index
 * `(event_id, client_ip_hash, created_at)`. La clé est hachée par Postgres
 * (`hashtextextended`) : deux couples différents peuvent rarement tomber sur
 * la même, et ne font alors que s'attendre.
 */
@Injectable()
export class PrismaSelectionOpenings extends SelectionOpenings {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async countSinceUnderLock(eventId: string, clientIpHash: string, since: Date): Promise<number> {
    const key = `folie_event.selection-ip:${eventId}:${clientIpHash}`;
    await this.prisma.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
    return this.prisma.folieEventSelection.count({
      where: { eventId, clientIpHash, createdAt: { gt: since } },
    });
  }
}
