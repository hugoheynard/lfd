import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { PaidSeats } from "../domain/ports/paid-seats.js";
import type { ReturnedLine, SeatClaim } from "../domain/seat-claim.js";

/** Par tarif, les places demandées et le quota que le programme donne. */
interface TypeDemand {
  count: number;
  quota: number | null;
}

function demandsOf(claims: readonly SeatClaim[]): Map<string, TypeDemand> {
  const demands = new Map<string, TypeDemand>();
  for (const { lines } of claims) {
    for (const { ticketTypeId, count, quota } of lines) {
      const known = demands.get(ticketTypeId);
      demands.set(ticketTypeId, { count: (known?.count ?? 0) + count, quota });
    }
  }
  return demands;
}

/**
 * Les écritures du paiement sur la jauge, en SQL, dans l'ordre unique des
 * verrous (`plan-e5.md`, § 6.0) : les séances, puis les tarifs par identifiant.
 */
@Injectable()
export class PrismaPaidSeats extends PaidSeats {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async recordSold(legalEntityId: string, lines: readonly ReturnedLine[]): Promise<void> {
    const sorted = [...lines].sort((a, b) => a.ticketTypeId.localeCompare(b.ticketTypeId));
    for (const { ticketTypeId, count } of sorted) {
      await this.prisma.$executeRaw`
        UPDATE "folie_event"."ticket_type_stock"
           SET "sold" = "sold" + ${count}, "high_water" = GREATEST("high_water", "sold" + ${count})
         WHERE "ticket_type_id" = ${ticketTypeId} AND "legal_entity_id" = ${legalEntityId}`;
    }
  }

  /** Verrouiller, vérifier, puis écrire : sous `FOR UPDATE`, personne ne prend entre les deux. */
  async retake(claims: readonly SeatClaim[]): Promise<boolean> {
    const sorted = [...claims].sort((a, b) => a.sessionId.localeCompare(b.sessionId));
    for (const claim of sorted) {
      const [row] = await this.prisma.$queryRaw<readonly { taken: number }[]>`
        SELECT "taken" FROM "folie_event"."seat_stock"
         WHERE "session_id" = ${claim.sessionId} AND "legal_entity_id" = ${claim.legalEntityId}
         FOR UPDATE`;
      if ((row?.taken ?? 0) + claim.total > claim.capacity) {
        return false;
      }
    }
    const demands = demandsOf(sorted);
    for (const ticketTypeId of [...demands.keys()].sort()) {
      const quota = demands.get(ticketTypeId)?.quota ?? null;
      const count = demands.get(ticketTypeId)?.count ?? 0;
      const [row] = await this.prisma.$queryRaw<readonly { taken: number }[]>`
        SELECT "taken" FROM "folie_event"."ticket_type_stock"
         WHERE "ticket_type_id" = ${ticketTypeId} AND "legal_entity_id" = ${sorted[0]?.legalEntityId ?? ""}
         FOR UPDATE`;
      if (quota !== null && (row?.taken ?? 0) + count > quota) {
        return false;
      }
    }
    await this.takeBeyondCapacity(sorted);
    return true;
  }

  async takeBeyondCapacity(claims: readonly SeatClaim[]): Promise<void> {
    const sorted = [...claims].sort((a, b) => a.sessionId.localeCompare(b.sessionId));
    for (const { legalEntityId, eventId, sessionId, total } of sorted) {
      await this.prisma.$executeRaw`
        INSERT INTO "folie_event"."seat_stock" ("session_id", "legal_entity_id", "event_id", "taken")
        VALUES (${sessionId}, ${legalEntityId}, ${eventId}, ${total})
        ON CONFLICT ("session_id") DO UPDATE SET "taken" = "seat_stock"."taken" + ${total}
         WHERE "seat_stock"."legal_entity_id" = ${legalEntityId}`;
    }
    const first = sorted[0];
    if (first === undefined) {
      return;
    }
    const demands = demandsOf(sorted);
    for (const ticketTypeId of [...demands.keys()].sort()) {
      const count = demands.get(ticketTypeId)?.count ?? 0;
      await this.prisma.$executeRaw`
        INSERT INTO "folie_event"."ticket_type_stock" ("ticket_type_id", "legal_entity_id", "event_id", "taken")
        VALUES (${ticketTypeId}, ${first.legalEntityId}, ${first.eventId}, ${count})
        ON CONFLICT ("ticket_type_id") DO UPDATE SET "taken" = "ticket_type_stock"."taken" + ${count}
         WHERE "ticket_type_stock"."legal_entity_id" = ${first.legalEntityId}`;
    }
  }
}
