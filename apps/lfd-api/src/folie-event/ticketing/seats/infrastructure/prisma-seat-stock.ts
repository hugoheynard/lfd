import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import type { SeatClaim, SeatReturn } from "../domain/seat-claim.js";
import {
  SeatsOverReturnedError,
  SessionFullError,
  TicketTypeSoldOutError,
} from "../domain/seat-errors.js";
import { SeatStock } from "../domain/ports/seat-stock.js";

/**
 * La jauge en SQL : chaque prise est un `UPDATE … WHERE taken + n <= limite
 * RETURNING`, et une ligne absente naît d'abord par `INSERT … ON CONFLICT DO
 * NOTHING`. Deux prises simultanées sur la dernière place se sérialisent sur
 * la ligne : la seconde relit le compte de la première, et n'obtient rien.
 */
@Injectable()
export class PrismaSeatStock extends SeatStock {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async take(claim: SeatClaim): Promise<void> {
    const { legalEntityId, eventId, sessionId, capacity } = claim;
    const n = claim.total;
    await this.prisma.$executeRaw`
      INSERT INTO "folie_event"."seat_stock" ("session_id", "legal_entity_id", "event_id", "taken")
      VALUES (${sessionId}, ${legalEntityId}, ${eventId}, 0)
      ON CONFLICT ("session_id") DO NOTHING`;
    const seats = await this.prisma.$queryRaw<readonly { taken: number }[]>`
      UPDATE "folie_event"."seat_stock" SET "taken" = "taken" + ${n}
       WHERE "session_id" = ${sessionId} AND "legal_entity_id" = ${legalEntityId}
         AND "taken" + ${n} <= ${capacity}
      RETURNING "taken"`;
    if (seats.length === 0) {
      throw new SessionFullError();
    }
    for (const { ticketTypeId, quota, count } of claim.lines) {
      await this.prisma.$executeRaw`
        INSERT INTO "folie_event"."ticket_type_stock" ("ticket_type_id", "legal_entity_id", "event_id", "taken")
        VALUES (${ticketTypeId}, ${legalEntityId}, ${eventId}, 0)
        ON CONFLICT ("ticket_type_id") DO NOTHING`;
      const typed = await this.prisma.$queryRaw<readonly { taken: number }[]>`
        UPDATE "folie_event"."ticket_type_stock" SET "taken" = "taken" + ${count}
         WHERE "ticket_type_id" = ${ticketTypeId} AND "legal_entity_id" = ${legalEntityId}
           AND (${quota}::int IS NULL OR "taken" + ${count} <= ${quota}::int)
        RETURNING "taken"`;
      if (typed.length === 0) {
        throw new TicketTypeSoldOutError(ticketTypeId);
      }
    }
  }

  async giveBack(returned: SeatReturn): Promise<void> {
    const { legalEntityId, sessionId } = returned;
    const n = returned.total;
    const seats = await this.prisma.$executeRaw`
      UPDATE "folie_event"."seat_stock" SET "taken" = "taken" - ${n}
       WHERE "session_id" = ${sessionId} AND "legal_entity_id" = ${legalEntityId}
         AND "taken" >= ${n}`;
    if (seats === 0) {
      throw new SeatsOverReturnedError();
    }
    for (const { ticketTypeId, count } of returned.lines) {
      const typed = await this.prisma.$executeRaw`
        UPDATE "folie_event"."ticket_type_stock" SET "taken" = "taken" - ${count}
         WHERE "ticket_type_id" = ${ticketTypeId} AND "legal_entity_id" = ${legalEntityId}
           AND "taken" >= ${count}`;
      if (typed === 0) {
        throw new SeatsOverReturnedError();
      }
    }
  }
}
