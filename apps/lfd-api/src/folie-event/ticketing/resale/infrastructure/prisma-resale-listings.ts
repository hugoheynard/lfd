import { Injectable } from "@nestjs/common";

import type { FolieEventResaleListing as ListingRow } from "../../../../platform/database/client/client.js";
import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { RESALE_PRICES } from "../../../programme/channels/index.js";
import { oneOf } from "../../tickets/infrastructure/ticket.mapper.js";
import {
  ResaleListingReader,
  type FreeListingsScope,
  type SessionWithListings,
} from "../domain/ports/resale-listing.reader.js";
import {
  ResaleListingRepository,
  type ListingsScope,
  type SessionListings,
} from "../domain/ports/resale-listing.repository.js";
import {
  ResaleListing,
  type ResaleListingSnapshot,
  type ResaleListingState,
} from "../domain/resale-listing.js";

const STATES: readonly ResaleListingState[] = ["listed", "withdrawn", "closed", "sold"];

/** Une garde qui tient encore son annonce. */
const LIVE_HOLD = { state: { in: ["held", "paying"] } };

function snapshotOf(row: ListingRow): ResaleListingSnapshot {
  const { soldCents, dueCents, soldPurchaseId, ...others } = row;
  return {
    ...others,
    price: oneOf(RESALE_PRICES, row.price, "folie_event.resale_listing.price"),
    state: oneOf(STATES, row.state, "folie_event.resale_listing.state"),
    sale:
      soldCents === null || dueCents === null || soldPurchaseId === null
        ? null
        : { soldCents, dueCents, purchaseId: soldPurchaseId },
  };
}

function saleColumns({ sale }: ResaleListingSnapshot) {
  return {
    soldCents: sale?.soldCents ?? null,
    dueCents: sale?.dueCents ?? null,
    soldPurchaseId: sale?.purchaseId ?? null,
  };
}

@Injectable()
export class PrismaResaleListingRepository extends ResaleListingRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  /** `ON CONFLICT DO NOTHING` : l'unicité partielle refuse sans lever. */
  async add(listing: ResaleListing): Promise<boolean> {
    const { sale: _sale, ...row } = listing.snapshot();
    const { count } = await this.prisma.folieEventResaleListing.createMany({
      data: [row],
      skipDuplicates: true,
    });
    return count === 1;
  }

  async listedForUpdate(ticketIds: readonly string[]): Promise<readonly ResaleListing[]> {
    if (ticketIds.length === 0) {
      return [];
    }
    const locked = await this.prisma.$queryRaw<readonly { id: string }[]>`
      SELECT "id" FROM "folie_event"."resale_listing"
       WHERE "ticket_id" = ANY(${[...ticketIds]}) AND "state" = 'listed'
       ORDER BY "id" FOR UPDATE`;
    return this.load(locked);
  }

  async loadForUpdate(listingIds: readonly string[]): Promise<readonly ResaleListing[]> {
    const locked = await this.prisma.$queryRaw<readonly { id: string }[]>`
      SELECT "id" FROM "folie_event"."resale_listing"
       WHERE "id" = ANY(${[...listingIds]}) ORDER BY "id" FOR UPDATE`;
    return this.load(locked);
  }

  /**
   * La garde se relit dans une seconde lecture : celle d'un acheteur validée
   * entre la photo de la première et la prise du verrou n'y serait pas.
   */
  async takeFree(listingIds: readonly string[], count: number): Promise<readonly ResaleListing[]> {
    const locked = await this.prisma.$queryRaw<readonly { id: string }[]>`
      SELECT l."id" FROM "folie_event"."resale_listing" l
       WHERE l."id" = ANY(${[...listingIds]}) AND l."state" = 'listed'
         AND NOT EXISTS (SELECT 1 FROM "folie_event"."seat_hold" h
                          WHERE h."resale_listing_id" = l."id" AND h."state" IN ('held', 'paying'))
       ORDER BY l."listed_at", l."id" LIMIT ${count} FOR UPDATE OF l SKIP LOCKED`;
    const held = await this.heldUntil(locked.map(({ id }) => id));
    return this.load(locked.filter(({ id }) => !held.has(id)));
  }

  async heldUntil(listingIds: readonly string[]): Promise<ReadonlyMap<string, Date>> {
    if (listingIds.length === 0) {
      return new Map();
    }
    const held = await this.prisma.$queryRaw<readonly { id: string; until: Date }[]>`
      SELECT h."resale_listing_id" AS "id", coalesce(s."paying_until", s."expires_at") AS "until"
        FROM "folie_event"."seat_hold" h
        JOIN "folie_event"."selection" s ON s."id" = h."selection_id"
       WHERE h."resale_listing_id" = ANY(${[...listingIds]}) AND h."state" IN ('held', 'paying')`;
    return new Map(held.map(({ id, until }) => [id, until]));
  }

  async listedOfSession({
    legalEntityId,
    sessionId,
  }: SessionListings): Promise<readonly ResaleListing[]> {
    const locked = await this.prisma.$queryRaw<readonly { id: string }[]>`
      SELECT "id" FROM "folie_event"."resale_listing"
       WHERE "session_id" = ${sessionId} AND "legal_entity_id" = ${legalEntityId} AND "state" = 'listed'
       ORDER BY "id" FOR UPDATE`;
    return this.load(locked);
  }

  async save(listing: ResaleListing): Promise<void> {
    const snapshot = listing.snapshot();
    const { id, state, settledAt } = snapshot;
    await this.prisma.folieEventResaleListing.update({
      where: { id },
      data: { state, settledAt, ...saleColumns(snapshot) },
    });
  }

  private async load(
    locked: readonly { readonly id: string }[],
  ): Promise<readonly ResaleListing[]> {
    if (locked.length === 0) {
      return [];
    }
    const rows = await this.prisma.folieEventResaleListing.findMany({
      where: { id: { in: locked.map(({ id }) => id) } },
      orderBy: [{ listedAt: "asc" }, { id: "asc" }],
    });
    return rows.map((row) => ResaleListing.restore(snapshotOf(row)));
  }

  async closeAll({ legalEntityId, eventId, sessionId }: ListingsScope, at: Date): Promise<number> {
    const { count } = await this.prisma.folieEventResaleListing.updateMany({
      where: {
        legalEntityId,
        eventId,
        state: "listed",
        ...(sessionId === null ? {} : { sessionId }),
      },
      data: { state: "closed", settledAt: at },
    });
    return count;
  }
}

@Injectable()
export class PrismaResaleListingReader extends ResaleListingReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async listedOf(
    ticketIds: readonly string[],
  ): Promise<ReadonlyMap<string, ResaleListingSnapshot>> {
    const rows = await this.prisma.folieEventResaleListing.findMany({
      where: { ticketId: { in: [...ticketIds] }, state: "listed" },
    });
    return new Map(rows.map((row) => [row.ticketId, snapshotOf(row)]));
  }

  async soldOf(ticketIds: readonly string[]): Promise<ReadonlyMap<string, ResaleListingSnapshot>> {
    const rows = await this.prisma.folieEventResaleListing.findMany({
      where: { ticketId: { in: [...ticketIds] }, state: "sold" },
    });
    return new Map(rows.map((row) => [row.ticketId, snapshotOf(row)]));
  }

  async freeOf({
    legalEntityId,
    eventId,
    sessionId,
    ticketTypeId,
  }: FreeListingsScope): Promise<readonly ResaleListingSnapshot[]> {
    const rows = await this.prisma.folieEventResaleListing.findMany({
      where: {
        legalEntityId,
        eventId,
        state: "listed",
        holds: { none: LIVE_HOLD },
        ticket: { state: "valid" },
        ...(sessionId === undefined ? {} : { sessionId }),
        ...(ticketTypeId === undefined ? {} : { ticketTypeId }),
      },
      orderBy: [{ listedAt: "asc" }, { id: "asc" }],
    });
    return rows.map(snapshotOf);
  }

  async byId(listingId: string): Promise<ResaleListingSnapshot | null> {
    const row = await this.prisma.folieEventResaleListing.findUnique({ where: { id: listingId } });
    return row === null ? null : snapshotOf(row);
  }

  sessionsWithListings(): Promise<readonly SessionWithListings[]> {
    return this.prisma.folieEventResaleListing.findMany({
      where: { state: "listed" },
      distinct: ["sessionId"],
      orderBy: { sessionId: "asc" },
      select: { legalEntityId: true, eventId: true, sessionId: true },
    });
  }
}
