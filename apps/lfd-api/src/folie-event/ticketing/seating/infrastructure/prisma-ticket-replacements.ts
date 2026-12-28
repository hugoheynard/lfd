import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import type { TicketCancellationReason } from "../../tickets/domain/ticket-snapshot.js";
import { TicketReplacements, type TicketReplacement } from "../domain/ports/ticket-replacements.js";
import { bookingRefOf } from "../domain/session-bookings.js";
import { originOf, type OriginColumns } from "./ticket-origin.js";

interface ReplacementRow extends OriginColumns {
  readonly before: string;
  readonly after: string;
  readonly sessionId: string;
  readonly samePerson: boolean;
}

/**
 * 🔴 Seul un REPORT garde la personne. `reissued_from` relie aussi un billet donné à
 * celui du donneur : le suivre donnerait au receveur la place et les allergies d'un
 * autre. On admet ce motif, et tout autre s'arrête là.
 */
const RESCHEDULED: TicketCancellationReason = "rescheduled";

@Injectable()
export class PrismaTicketReplacements extends TicketReplacements {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async of(sessionId: string): Promise<readonly TicketReplacement[]> {
    const rows = await this.prisma.$queryRaw<readonly ReplacementRow[]>`
      WITH RECURSIVE "chain" AS (
        SELECT "id" AS "before", "attendee_rev" AS "before_rev", "id" AS "after"
          FROM "folie_event"."ticket"
         WHERE "session_id" = ${sessionId}
        UNION ALL
        SELECT "chain"."before", "chain"."before_rev", "next"."id"
          FROM "chain"
          JOIN "folie_event"."ticket" AS "previous"
            ON "previous"."id" = "chain"."after" AND "previous"."cancellation_reason" = ${RESCHEDULED}
          JOIN "folie_event"."ticket" AS "next" ON "next"."reissued_from" = "previous"."id"
      )
      SELECT "chain"."before", "ticket"."id" AS "after", "ticket"."session_id" AS "sessionId",
             "ticket"."attendee_rev" = "chain"."before_rev" AS "samePerson",
             "ticket"."transfer_id" AS "transferId",
             "ticket"."purchase_id" AS "purchaseId",
             "ticket"."registration_id" AS "registrationId",
             "ticket"."offer_id" AS "offerId",
             "ticket"."reissued_offer_id" AS "reissuedOfferId"
        FROM "chain"
        JOIN "folie_event"."ticket" AS "ticket" ON "ticket"."id" = "chain"."after"
       WHERE "chain"."after" <> "chain"."before" AND "ticket"."state" IN ('valid', 'used')
       ORDER BY "chain"."before"`;
    return rows.map((row) => ({
      before: row.before,
      after: row.after,
      sessionId: row.sessionId,
      samePerson: row.samePerson,
      bookingRef: bookingRefOf(originOf(row)),
    }));
  }

  behind(
    ticketId: string,
  ): Promise<readonly { readonly ticketId: string; readonly sessionId: string }[]> {
    return this.prisma.$queryRaw<readonly { ticketId: string; sessionId: string }[]>`
      WITH RECURSIVE "chain" AS (
        SELECT "id", "session_id", "reissued_from"
          FROM "folie_event"."ticket"
         WHERE "id" = ${ticketId}
        UNION ALL
        SELECT "previous"."id", "previous"."session_id", "previous"."reissued_from"
          FROM "chain"
          JOIN "folie_event"."ticket" AS "previous"
            ON "previous"."id" = "chain"."reissued_from"
           AND "previous"."cancellation_reason" = ${RESCHEDULED}
      )
      SELECT "id" AS "ticketId", "session_id" AS "sessionId"
        FROM "chain"
       WHERE "id" <> ${ticketId}`;
  }
}
