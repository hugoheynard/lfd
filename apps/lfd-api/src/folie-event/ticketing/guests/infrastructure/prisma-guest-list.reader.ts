import { Injectable } from "@nestjs/common";

import { Prisma } from "../../../../platform/database/client/client.js";
import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { CorruptedRecordError } from "../../../../platform/database/json-columns.js";
import { purchaseStateOf } from "../../purchase/infrastructure/purchase.mapper.js";
import { ticketSnapshotOf } from "../../tickets/infrastructure/ticket.mapper.js";
import {
  GuestListReader,
  type Guest,
  type GuestPage,
  type GuestSearch,
  type GuestTicket,
} from "../domain/ports/guest-list.reader.js";

interface GuestRow {
  readonly kind: string;
  readonly id: string;
  readonly name: string;
  readonly email: string;
  readonly at: Date;
  readonly purchaseState: string | null;
  readonly totalCents: number | null;
}

/** `%` et `_` d'une recherche se lisent comme du texte, pas comme des jokers. */
function containing(text: string): string {
  return `%${text.replace(/[\\%_]/g, (match) => `\\${match}`)}%`;
}

/**
 * La recherche sur les personnes attribuées et les nouveaux porteurs : l'un des billets de cette
 * inscription, commande ou offre porte ce nom ou cette adresse. Le mur est
 * répété ici : la sous-requête lit les billets, pas la liste déjà murée.
 */
function attendeeMatches(
  owner: Prisma.Sql,
  legalEntityId: string,
  pattern: string | null,
): Prisma.Sql {
  return Prisma.sql`EXISTS (
    SELECT 1 FROM "folie_event"."ticket" a
     WHERE a."legal_entity_id" = ${legalEntityId}
       AND (a."registration_id" = ${owner} OR a."purchase_id" = ${owner}
            OR a."offer_id" = ${owner} OR a."reissued_offer_id" = ${owner})
       AND (a."attendee_name" ILIKE ${pattern} OR a."attendee_email" ILIKE ${pattern}
            OR (a."transfer_id" IS NOT NULL
                AND (a."holder_name" ILIKE ${pattern} OR a."holder_email" ILIKE ${pattern}))))`;
}

function kindOf(value: string): Guest["kind"] {
  if (value === "registration" || value === "offer" || value === "purchase") {
    return value;
  }
  throw new CorruptedRecordError("folie_event.guests.kind");
}

function purchaseOf({ purchaseState, totalCents }: GuestRow): Guest["purchase"] {
  return purchaseState === null || totalCents === null
    ? null
    : { state: purchaseStateOf(purchaseState), totalCents };
}

/**
 * Les inscriptions, les commandes payées et les offres d'un événement en une liste,
 * une commande qui attend son paiement n'en est pas, la société dans
 * chaque `where` ; puis les billets de la page seule, dans la même société.
 */
@Injectable()
export class PrismaGuestListReader extends GuestListReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async page(search: GuestSearch): Promise<GuestPage> {
    const { eventId, legalEntityId, offset, limit } = search;
    const pattern = search.text === null ? null : containing(search.text);
    // Une offre n'a qu'un billet : son nom et son adresse sont ceux du billet.
    const rows = await this.prisma.$queryRaw<readonly (GuestRow & { readonly total: number })[]>`
      WITH guests AS (
        SELECT 'registration' AS "kind", r."id", r."name", r."email", r."registered_at" AS "at",
               NULL::text AS "purchaseState", NULL::int AS "totalCents"
          FROM "folie_event"."registration" r
         WHERE r."event_id" = ${eventId} AND r."legal_entity_id" = ${legalEntityId}
        UNION ALL
        SELECT 'purchase', p."id", p."name", p."email", COALESCE(p."paid_at", p."created_at"),
               p."state", p."total_cents"
          FROM "folie_event"."purchase" p
         WHERE p."event_id" = ${eventId} AND p."legal_entity_id" = ${legalEntityId} AND p."state" <> 'open'
        UNION ALL
        SELECT 'offer', o."id", t."holder_name", t."holder_email", o."offered_at", NULL, NULL
          FROM "folie_event"."ticket_offer" o
          JOIN "folie_event"."ticket" t ON t."offer_id" = o."id" AND t."legal_entity_id" = o."legal_entity_id"
         WHERE o."event_id" = ${eventId} AND o."legal_entity_id" = ${legalEntityId}
      ), found AS (
        SELECT * FROM guests
         WHERE ${pattern}::text IS NULL OR "name" ILIKE ${pattern} OR "email" ILIKE ${pattern}
            OR ${attendeeMatches(Prisma.sql`guests."id"`, legalEntityId, pattern)}
      )
      SELECT f.*, (SELECT count(*) FROM found)::int AS "total"
        FROM found f
       ORDER BY f."at" DESC, f."id" DESC
      OFFSET ${offset} LIMIT ${limit}`;
    const total = rows[0]?.total ?? (offset === 0 ? 0 : await this.count(search, pattern));
    const tickets = await this.ticketsOf(rows, legalEntityId);
    return {
      total,
      guests: rows.map((row) => ({
        kind: kindOf(row.kind),
        id: row.id,
        name: row.name,
        email: row.email,
        at: row.at,
        purchase: purchaseOf(row),
        tickets: tickets.get(row.id) ?? [],
      })),
    };
  }

  /** Une page au-delà de la dernière : le compte se lit seul. */
  private async count(
    { eventId, legalEntityId }: GuestSearch,
    pattern: string | null,
  ): Promise<number> {
    const [row] = await this.prisma.$queryRaw<readonly { readonly total: number }[]>`
      SELECT (
        (SELECT count(*) FROM "folie_event"."registration" r
          WHERE r."event_id" = ${eventId} AND r."legal_entity_id" = ${legalEntityId}
            AND (${pattern}::text IS NULL OR r."name" ILIKE ${pattern} OR r."email" ILIKE ${pattern}
              OR ${attendeeMatches(Prisma.sql`r."id"`, legalEntityId, pattern)}))
        + (SELECT count(*) FROM "folie_event"."purchase" p
          WHERE p."event_id" = ${eventId} AND p."legal_entity_id" = ${legalEntityId} AND p."state" <> 'open'
            AND (${pattern}::text IS NULL OR p."name" ILIKE ${pattern} OR p."email" ILIKE ${pattern}
              OR ${attendeeMatches(Prisma.sql`p."id"`, legalEntityId, pattern)}))
        + (SELECT count(*) FROM "folie_event"."ticket" t
          WHERE t."event_id" = ${eventId} AND t."legal_entity_id" = ${legalEntityId} AND t."offer_id" IS NOT NULL
            AND (${pattern}::text IS NULL OR t."holder_name" ILIKE ${pattern} OR t."holder_email" ILIKE ${pattern}
              OR ${attendeeMatches(Prisma.sql`t."offer_id"`, legalEntityId, pattern)}))
      )::int AS "total"`;
    return row?.total ?? 0;
  }

  /** Les billets de la page, rangés sous leur inscription, leur commande ou leur offre — réémis d'un report compris. */
  private async ticketsOf(
    rows: readonly GuestRow[],
    legalEntityId: string,
  ): Promise<ReadonlyMap<string, readonly GuestTicket[]>> {
    const ids = rows.map(({ id }) => id);
    if (ids.length === 0) {
      return new Map();
    }
    const found = await this.prisma.folieEventTicket.findMany({
      where: {
        legalEntityId,
        OR: [
          { registrationId: { in: ids } },
          { purchaseId: { in: ids } },
          { offerId: { in: ids } },
          { reissuedOfferId: { in: ids } },
        ],
      },
      orderBy: [{ printStartsAt: "asc" }, { issuedAt: "asc" }, { id: "asc" }],
    });
    const byGuest = new Map<string, GuestTicket[]>();
    for (const row of found) {
      const ticket = ticketSnapshotOf(row);
      const owner =
        ticket.registrationId ?? ticket.purchaseId ?? ticket.offerId ?? ticket.reissuedOfferId;
      if (owner === null) {
        continue;
      }
      byGuest.set(owner, [
        ...(byGuest.get(owner) ?? []),
        {
          id: ticket.id,
          code: ticket.code,
          sessionId: ticket.sessionId,
          startsAt: ticket.print.startsAt,
          ticketTypeId: ticket.ticketTypeId,
          ticketTypeName: ticket.print.ticketTypeName,
          state: ticket.state,
          cancelledAt: ticket.cancelledAt,
          enteredAt: ticket.firstEntryAt,
          given: ticket.cancellationReason === "transferred",
          resold: ticket.cancellationReason === "resold",
          holder:
            ticket.transferId === null
              ? null
              : { name: ticket.holderName, email: ticket.holderEmail },
          attendee:
            ticket.attendeeName === null
              ? null
              : { name: ticket.attendeeName, email: ticket.attendeeEmail },
        },
      ]);
    }
    return byGuest;
  }
}
