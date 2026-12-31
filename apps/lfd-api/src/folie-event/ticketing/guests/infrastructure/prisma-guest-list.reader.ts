import { searchBy, searchTermsOf, searchWordsOf, typoBudget } from "@lfd/contracts/text-search";
import { Injectable } from "@nestjs/common";

import { Prisma } from "../../../../platform/database/client/client.js";
import { foldedText } from "../../../../platform/database/folded-text.js";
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

/** Les inscriptions, les commandes payées et les offres de l'événement, sous le mur. */
function guestsOf({ eventId, legalEntityId }: GuestSearch): Prisma.Sql {
  // Une offre n'a qu'un billet : son nom et son adresse sont ceux du billet.
  return Prisma.sql`
    SELECT 'registration' AS "kind", r."id", r."name", r."email", r."registered_at" AS "at",
           NULL::text AS "purchaseState", NULL::int AS "totalCents", r."legal_entity_id"
      FROM "folie_event"."registration" r
     WHERE r."event_id" = ${eventId} AND r."legal_entity_id" = ${legalEntityId}
    UNION ALL
    SELECT 'purchase', p."id", p."name", p."email", COALESCE(p."paid_at", p."created_at"),
           p."state", p."total_cents", p."legal_entity_id"
      FROM "folie_event"."purchase" p
     WHERE p."event_id" = ${eventId} AND p."legal_entity_id" = ${legalEntityId} AND p."state" <> 'open'
    UNION ALL
    SELECT 'offer', o."id", t."holder_name", t."holder_email", o."offered_at", NULL, NULL,
           o."legal_entity_id"
      FROM "folie_event"."ticket_offer" o
      JOIN "folie_event"."ticket" t ON t."offer_id" = o."id" AND t."legal_entity_id" = o."legal_entity_id"
     WHERE o."event_id" = ${eventId} AND o."legal_entity_id" = ${legalEntityId}`;
}

/**
 * Les personnes d'une ligne `g` : la sienne, celles à qui ses billets sont
 * attribués, et les nouveaux porteurs d'un billet donné. Le mur est répété : la
 * sous-requête lit les billets, pas la liste déjà murée.
 */
const PEOPLE = Prisma.sql`CONCAT_WS(' ', g."name", g."email", (
  SELECT STRING_AGG(CONCAT_WS(' ', a."attendee_name", a."attendee_email",
           CASE WHEN a."transfer_id" IS NOT NULL THEN a."holder_name" END,
           CASE WHEN a."transfer_id" IS NOT NULL THEN a."holder_email" END), ' ')
    FROM "folie_event"."ticket" a
   WHERE a."legal_entity_id" = g."legal_entity_id"
     AND (a."registration_id" = g."id" OR a."purchase_id" = g."id"
          OR a."offer_id" = g."id" OR a."reissued_offer_id" = g."id")))`;

const EVERYONE = Prisma.sql`TRUE`;

/** Chaque mot tapé se trouve chez une personne de la ligne, sans casse ni accents. */
function containingEveryTerm(text: string): Prisma.Sql {
  const terms = searchTermsOf(text);
  return terms.length === 0
    ? EVERYONE
    : Prisma.join(
        terms.map((term) => Prisma.sql`POSITION(${term} IN ${foldedText(PEOPLE)}) > 0`),
        " AND ",
      );
}

/** Un mot au moins peut porter une faute : sinon, relire les noms ne trouverait rien. */
function mayBeMistyped(text: string): boolean {
  return searchWordsOf(text).some((word) => !/\p{N}/u.test(word) && typoBudget(word.length) > 0);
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
 *
 * Les fautes de frappe ne se cherchent que si rien ne répond exactement.
 */
@Injectable()
export class PrismaGuestListReader extends GuestListReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async page(search: GuestSearch): Promise<GuestPage> {
    const { text } = search;
    if (text === null) {
      return this.read(search, EVERYONE);
    }
    const exact = await this.read(search, containingEveryTerm(text));
    if (exact.total > 0 || !mayBeMistyped(text)) {
      return exact;
    }
    const near = await this.nearlyNamed(search, text);
    return near.length === 0 ? exact : this.read(search, Prisma.sql`g."id" = ANY(${near})`);
  }

  private async read(search: GuestSearch, matching: Prisma.Sql): Promise<GuestPage> {
    const { legalEntityId, offset, limit } = search;
    const rows = await this.prisma.$queryRaw<readonly (GuestRow & { readonly total: number })[]>`
      WITH guests AS (${guestsOf(search)}),
      found AS (SELECT g.* FROM guests g WHERE ${matching})
      SELECT f.*, (SELECT count(*) FROM found)::int AS "total"
        FROM found f
       ORDER BY f."at" DESC, f."id" DESC
      OFFSET ${offset} LIMIT ${limit}`;
    const total = rows[0]?.total ?? (offset === 0 ? 0 : await this.count(search, matching));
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
  private async count(search: GuestSearch, matching: Prisma.Sql): Promise<number> {
    const [row] = await this.prisma.$queryRaw<readonly { readonly total: number }[]>`
      WITH guests AS (${guestsOf(search)})
      SELECT count(*)::int AS "total" FROM guests g WHERE ${matching}`;
    return row?.total ?? 0;
  }

  /**
   * Les lignes qui répondent à une ou deux fautes près, par le moteur commun. Lit les
   * noms de tout l'événement : seulement quand rien ne répond exactement.
   */
  private async nearlyNamed(search: GuestSearch, text: string): Promise<string[]> {
    const rows = await this.prisma.$queryRaw<
      readonly { readonly id: string; readonly people: string }[]
    >`
      WITH guests AS (${guestsOf(search)})
      SELECT g."id", ${PEOPLE} AS "people" FROM guests g`;
    return searchBy(rows, text, ({ people }) => [people]).map(({ id }) => id);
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
