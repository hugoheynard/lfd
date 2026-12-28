import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import type { SeatClaim, SeatReturn } from "../domain/seat-claim.js";
import {
  SeatsOverReturnedError,
  SessionFullError,
  TicketTypeSoldOutError,
} from "../domain/seat-errors.js";
import { RankedSeatStock, type RanksReached } from "../domain/ports/ranked-seat-stock.js";
import { SeatStock } from "../domain/ports/seat-stock.js";

/**
 * La prise en SQL : chaque compteur est un `UPDATE … WHERE taken + n <= limite
 * RETURNING`, et une ligne absente naît d'abord par `INSERT … ON CONFLICT DO
 * NOTHING`. Deux prises simultanées sur la dernière place se sérialisent sur
 * la ligne : la seconde relit le compte de la première, et n'obtient rien. Le
 * `RETURNING` du tarif rend aussi `sold` et `high_water`, lus sur la ligne
 * verrouillée : le rang de l'échelle de prix.
 */
async function takeSeats(prisma: PrismaService, claim: SeatClaim): Promise<RanksReached> {
  const { legalEntityId, eventId, sessionId, capacity } = claim;
  const n = claim.total;
  await prisma.$executeRaw`
    INSERT INTO "folie_event"."seat_stock" ("session_id", "legal_entity_id", "event_id", "taken")
    VALUES (${sessionId}, ${legalEntityId}, ${eventId}, 0)
    ON CONFLICT ("session_id") DO NOTHING`;
  const seats = await prisma.$queryRaw<readonly { taken: number }[]>`
    UPDATE "folie_event"."seat_stock" SET "taken" = "taken" + ${n}
     WHERE "session_id" = ${sessionId} AND "legal_entity_id" = ${legalEntityId}
       AND "taken" + ${n} <= ${capacity}
    RETURNING "taken"`;
  if (seats.length === 0) {
    throw new SessionFullError();
  }
  const ranks = new Map<string, number>();
  for (const { ticketTypeId, quota, count } of claim.lines) {
    await prisma.$executeRaw`
      INSERT INTO "folie_event"."ticket_type_stock" ("ticket_type_id", "legal_entity_id", "event_id", "taken")
      VALUES (${ticketTypeId}, ${legalEntityId}, ${eventId}, 0)
      ON CONFLICT ("ticket_type_id") DO NOTHING`;
    const [typed] = await prisma.$queryRaw<readonly { reached: number }[]>`
      UPDATE "folie_event"."ticket_type_stock" SET "taken" = "taken" + ${count}
       WHERE "ticket_type_id" = ${ticketTypeId} AND "legal_entity_id" = ${legalEntityId}
         AND (${quota}::int IS NULL OR "taken" + ${count} <= ${quota}::int)
      RETURNING GREATEST("high_water", "sold") AS "reached"`;
    if (typed === undefined) {
      throw new TicketTypeSoldOutError(ticketTypeId);
    }
    ranks.set(ticketTypeId, typed.reached);
  }
  return ranks;
}

/** La jauge en SQL, pour qui prend et rend des places sans lire de prix. */
@Injectable()
export class PrismaSeatStock extends SeatStock {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async take(claim: SeatClaim): Promise<void> {
    await takeSeats(this.prisma, claim);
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
    for (const { ticketTypeId, count, paid = 0 } of returned.lines) {
      // Une place payée rendue sort aussi de `sold` ; `high_water` garde le cliquet.
      const typed = await this.prisma.$executeRaw`
        UPDATE "folie_event"."ticket_type_stock"
           SET "taken" = "taken" - ${count}, "sold" = "sold" - ${paid}
         WHERE "ticket_type_id" = ${ticketTypeId} AND "legal_entity_id" = ${legalEntityId}
           AND "taken" >= ${count} AND "sold" >= ${paid}`;
      if (typed === 0) {
        throw new SeatsOverReturnedError();
      }
    }
  }
}

/** La même prise, qui rend le rang de chaque tarif. */
@Injectable()
export class PrismaRankedSeatStock extends RankedSeatStock {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  take(claim: SeatClaim): Promise<RanksReached> {
    return takeSeats(this.prisma, claim);
  }
}
