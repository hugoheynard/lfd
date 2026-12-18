import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import type { DoorPassage, PresenceDelta } from "../domain/door-passage.js";
import type { DoorScope } from "../domain/door-roster.js";
import { DoorPassageLedger } from "../domain/ports/door-passage-ledger.js";
import { doorPassageOf, doorPassageRowOf } from "./door-passage.mapper.js";

/**
 * Le registre et le compteur, dans la transaction de l'appelant. Le verrou
 * consultatif par accès est haché par Postgres, comme ceux de l'inscription :
 * deux accès qui tomberaient sur la même clé ne font que s'attendre.
 */
@Injectable()
export class PrismaDoorPassageLedger extends DoorPassageLedger {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async serialize(accessId: string): Promise<void> {
    const key = `folie_event.door_passage:${accessId}`;
    await this.prisma.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))`;
  }

  async recorded(accessId: string, clientIds: readonly string[]): Promise<readonly DoorPassage[]> {
    if (clientIds.length === 0) {
      return [];
    }
    const rows = await this.prisma.folieEventDoorPassage.findMany({
      where: { accessId, clientId: { in: [...clientIds] } },
    });
    return rows.map(doorPassageOf);
  }

  async record(passages: readonly DoorPassage[]): Promise<void> {
    if (passages.length === 0) {
      return;
    }
    // `ON CONFLICT DO NOTHING` : le passage déjà enregistré garde son classement.
    await this.prisma.folieEventDoorPassage.createMany({
      data: passages.map(doorPassageRowOf),
      skipDuplicates: true,
    });
  }

  async count({ legalEntityId, sessionId }: DoorScope, delta: PresenceDelta): Promise<void> {
    const { ticketEntries, walkIns, exits } = delta;
    if (ticketEntries + walkIns + exits === 0) {
      return;
    }
    await this.prisma.$executeRaw`
      INSERT INTO "folie_event"."door_presence"
             ("session_id", "legal_entity_id", "ticket_entries", "walk_ins", "exits")
      VALUES (${sessionId}, ${legalEntityId}, ${ticketEntries}, ${walkIns}, ${exits})
      ON CONFLICT ("session_id") DO UPDATE
         SET "ticket_entries" = "door_presence"."ticket_entries" + EXCLUDED."ticket_entries",
             "walk_ins" = "door_presence"."walk_ins" + EXCLUDED."walk_ins",
             "exits" = "door_presence"."exits" + EXCLUDED."exits"
       WHERE "door_presence"."legal_entity_id" = ${legalEntityId}`;
  }
}
