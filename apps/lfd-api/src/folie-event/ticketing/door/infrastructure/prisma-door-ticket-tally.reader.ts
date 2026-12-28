import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import type { DoorTicketTally } from "../domain/door-flags.js";
import type { DoorScope } from "../domain/door-roster.js";
import { DoorTicketTallyReader } from "../domain/ports/door-ticket-tally.reader.js";

const ENTERED = "used";
const EXPECTED = ["valid", "used"];

/** Deux comptes groupés par état, dans le mur de la société. */
@Injectable()
export class PrismaDoorTicketTallyReader extends DoorTicketTallyReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async of({ legalEntityId, sessionId }: DoorScope): Promise<DoorTicketTally> {
    const groups = await this.prisma.folieEventTicket.groupBy({
      by: ["state"],
      where: { sessionId, legalEntityId, state: { in: EXPECTED } },
      _count: { _all: true },
    });
    const countOf = (state: string) =>
      groups.find((group) => group.state === state)?._count._all ?? 0;
    return {
      entered: countOf(ENTERED),
      expected: EXPECTED.reduce((sum, state) => sum + countOf(state), 0),
    };
  }
}
