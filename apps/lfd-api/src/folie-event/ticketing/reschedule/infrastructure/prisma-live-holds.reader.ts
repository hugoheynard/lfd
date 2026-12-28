import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { LiveHoldsReader } from "../domain/ports/live-holds.reader.js";

/** Les gardes qui peuvent encore devenir des billets (`plan-e4.md`, § 5.2). */
const LIVE_STATES = ["held", "paying"];

@Injectable()
export class PrismaLiveHoldsReader extends LiveHoldsReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  countOn(sessionId: string, legalEntityId: string): Promise<number> {
    return this.prisma.folieEventSeatHold.count({
      where: { sessionId, legalEntityId, state: { in: LIVE_STATES } },
    });
  }
}
