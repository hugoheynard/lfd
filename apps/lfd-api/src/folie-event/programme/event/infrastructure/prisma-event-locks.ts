import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { EventLocks, type LockedEvent } from "../../channels/event-locks.js";
import { readResale } from "./resale-columns.js";

/**
 * Le `FOR SHARE` sur la ligne de l'événement, le même que prend
 * `PrismaOpenSessions` : deux lectures sous ce verrou dans une transaction ne
 * se gênent pas, et un geste de l'équipe (`FOR UPDATE`) les attend.
 */
@Injectable()
export class PrismaEventLocks extends EventLocks {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async share(eventId: string): Promise<LockedEvent | null> {
    const [row] = await this.prisma.$queryRaw<
      readonly {
        legal_entity_id: string;
        number: string;
        status: string;
        card_account: string | null;
        buyer_refund_hours_before: number | null;
        transfer_allowed: boolean;
        transfer_invitations: boolean;
        resale_price: string | null;
        resale_opens: string;
        resale_closes_minutes: number;
        resale_fee_cents: number;
      }[]
    >`
      SELECT "legal_entity_id", "number", "status"::text AS "status", "card_account",
             "buyer_refund_hours_before", "transfer_allowed", "transfer_invitations",
             "resale_price", "resale_opens", "resale_closes_minutes", "resale_fee_cents"
        FROM "folie_event"."event" WHERE "id" = ${eventId} FOR SHARE`;
    if (row === undefined) {
      return null;
    }
    return {
      legalEntityId: row.legal_entity_id,
      number: row.number,
      cancelled: row.status === "cancelled",
      cardAccount: row.card_account,
      buyerRefundHoursBefore: row.buyer_refund_hours_before,
      transferAllowed: row.transfer_allowed,
      transferInvitations: row.transfer_invitations,
      resale: readResale({
        resalePrice: row.resale_price,
        resaleOpens: row.resale_opens,
        resaleClosesMinutes: row.resale_closes_minutes,
        resaleFeeCents: row.resale_fee_cents,
      }),
    };
  }
}
