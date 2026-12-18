import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { NO_PRESENCE } from "../domain/door-presence.js";
import type { PresenceDelta } from "../domain/door-passage.js";
import type { DoorScope } from "../domain/door-roster.js";
import { DoorPresenceReader } from "../domain/ports/door-presence.reader.js";

@Injectable()
export class PrismaDoorPresenceReader extends DoorPresenceReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async of({ legalEntityId, sessionId }: DoorScope): Promise<PresenceDelta> {
    const row = await this.prisma.folieEventDoorPresence.findFirst({
      where: { sessionId, legalEntityId },
      select: { ticketEntries: true, walkIns: true, exits: true },
    });
    return row ?? NO_PRESENCE;
  }
}
