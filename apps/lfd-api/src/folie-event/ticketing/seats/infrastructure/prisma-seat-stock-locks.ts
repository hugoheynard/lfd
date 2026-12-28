import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { SeatStockLocks } from "../domain/ports/seat-stock-locks.js";
import type { SeatReturn } from "../domain/seat-claim.js";

@Injectable()
export class PrismaSeatStockLocks extends SeatStockLocks {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async lock(returned: readonly SeatReturn[]): Promise<void> {
    if (returned.length === 0) {
      return;
    }
    const legalEntityIds = [...new Set(returned.map(({ legalEntityId }) => legalEntityId))];
    const sessionIds = [...new Set(returned.map(({ sessionId }) => sessionId))];
    const ticketTypeIds = [
      ...new Set(returned.flatMap(({ lines }) => lines.map(({ ticketTypeId }) => ticketTypeId))),
    ];
    await this.prisma.$queryRaw`
      SELECT "session_id" FROM "folie_event"."seat_stock"
       WHERE "session_id" = ANY(${sessionIds}) AND "legal_entity_id" = ANY(${legalEntityIds})
       ORDER BY "session_id" FOR UPDATE`;
    await this.prisma.$queryRaw`
      SELECT "ticket_type_id" FROM "folie_event"."ticket_type_stock"
       WHERE "ticket_type_id" = ANY(${ticketTypeIds}) AND "legal_entity_id" = ANY(${legalEntityIds})
       ORDER BY "ticket_type_id" FOR UPDATE`;
  }
}
