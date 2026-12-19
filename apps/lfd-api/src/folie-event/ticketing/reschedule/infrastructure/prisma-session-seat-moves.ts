import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { SeatsOverReturnedError, SessionFullError } from "../../seats/domain/seat-errors.js";
import { SessionSeatMoves, type SeatMove } from "../domain/ports/session-seat-moves.js";

/**
 * Le déplacement en SQL, comme la prise (`prisma-seat-stock.ts`) : l'ancienne
 * séance d'abord, puis la nouvelle, chacune par une écriture conditionnelle.
 * La ligne de la nouvelle naît par `INSERT … ON CONFLICT DO NOTHING`.
 */
@Injectable()
export class PrismaSessionSeatMoves extends SessionSeatMoves {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async move(seats: SeatMove): Promise<void> {
    const { legalEntityId, eventId, fromSessionId, toSessionId, count, capacity } = seats;
    const left = await this.prisma.$executeRaw`
      UPDATE "folie_event"."seat_stock" SET "taken" = "taken" - ${count}
       WHERE "session_id" = ${fromSessionId} AND "legal_entity_id" = ${legalEntityId}
         AND "taken" >= ${count}`;
    if (left === 0) {
      throw new SeatsOverReturnedError();
    }
    await this.prisma.$executeRaw`
      INSERT INTO "folie_event"."seat_stock" ("session_id", "legal_entity_id", "event_id", "taken")
      VALUES (${toSessionId}, ${legalEntityId}, ${eventId}, 0)
      ON CONFLICT ("session_id") DO NOTHING`;
    const arrived = await this.prisma.$executeRaw`
      UPDATE "folie_event"."seat_stock" SET "taken" = "taken" + ${count}
       WHERE "session_id" = ${toSessionId} AND "legal_entity_id" = ${legalEntityId}
         AND "taken" + ${count} <= ${capacity}`;
    if (arrived === 0) {
      throw new SessionFullError();
    }
  }
}
