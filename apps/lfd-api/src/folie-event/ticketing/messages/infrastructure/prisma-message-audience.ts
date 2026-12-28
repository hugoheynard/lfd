import { Injectable } from "@nestjs/common";

import { Prisma } from "../../../../platform/database/client/client.js";
import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { ticketSnapshotOf } from "../../tickets/infrastructure/ticket.mapper.js";
import {
  MessageAudience,
  type AudienceCount,
  type MessageRecipient,
  type MessageTarget,
} from "../domain/ports/message-audience.js";

interface AddressRow {
  readonly ticketId: string;
  readonly email: string;
  readonly language: string;
  readonly addressPrint: string;
}

/**
 * Une ligne par adresse qui tient un billet de la séance : son premier billet, et
 * la langue de qui le tient. L'empreinte se calcule en SQL, pour écarter les
 * adresses déjà servies sans les ramener.
 */
function holdersOf(sessionId: string, legalEntityId: string): Prisma.Sql {
  return Prisma.sql`
    SELECT DISTINCT ON (lower(t."holder_email"))
           t."id" AS "ticketId", t."holder_email" AS "email",
           COALESCE(tr."language", r."language", s."language", o."language") AS "language",
           encode(sha256(convert_to(lower(t."holder_email"), 'UTF8')), 'hex') AS "addressPrint"
      FROM "folie_event"."ticket" t
      LEFT JOIN "folie_event"."ticket_transfer" tr ON tr."id" = t."transfer_id"
      LEFT JOIN "folie_event"."registration" r ON r."id" = t."registration_id"
      LEFT JOIN "folie_event"."purchase" p ON p."id" = t."purchase_id"
      LEFT JOIN "folie_event"."selection" s ON s."id" = p."selection_id"
      LEFT JOIN "folie_event"."ticket_offer" o
        ON o."id" = COALESCE(t."offer_id", t."reissued_offer_id")
     WHERE t."session_id" = ${sessionId} AND t."legal_entity_id" = ${legalEntityId}
       AND t."state" IN ('valid', 'used')
     ORDER BY lower(t."holder_email"), t."id"`;
}

@Injectable()
export class PrismaMessageAudience extends MessageAudience {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async count(sessionId: string, legalEntityId: string): Promise<AudienceCount> {
    const [row] = await this.prisma.$queryRaw<readonly AudienceCount[]>`
      SELECT count(*)::int AS "addresses",
             (count(*) FILTER (WHERE h."language" = 'en'))::int AS "inEnglish"
        FROM (${holdersOf(sessionId, legalEntityId)}) h`;
    return row ?? { addresses: 0, inEnglish: 0 };
  }

  async next(
    { id, legalEntityId, sessionId }: MessageTarget,
    limit: number,
  ): Promise<readonly MessageRecipient[]> {
    const rows = await this.prisma.$queryRaw<readonly AddressRow[]>`
      SELECT h.*
        FROM (${holdersOf(sessionId, legalEntityId)}) h
       WHERE NOT EXISTS (SELECT 1 FROM "folie_event"."event_message_recipient" x
                          WHERE x."message_id" = ${id} AND x."address_print" = h."addressPrint")
       ORDER BY h."ticketId"
       LIMIT ${limit}`;
    const tickets = await this.prisma.folieEventTicket.findMany({
      where: { legalEntityId, id: { in: rows.map(({ ticketId }) => ticketId) } },
    });
    const byId = new Map(tickets.map((ticket) => [ticket.id, ticketSnapshotOf(ticket)]));
    return rows.flatMap(({ ticketId, email, language, addressPrint }) => {
      const ticket = byId.get(ticketId);
      return ticket === undefined
        ? []
        : [{ email, addressPrint, ticket, language: language === "en" ? "en" : "fr" }];
    });
  }

  async markServed(
    messageId: string,
    recipients: readonly MessageRecipient[],
    at: Date,
  ): Promise<void> {
    await this.prisma.folieEventEventMessageRecipient.createMany({
      data: recipients.map(({ addressPrint }) => ({ messageId, addressPrint, requestedAt: at })),
    });
  }
}
