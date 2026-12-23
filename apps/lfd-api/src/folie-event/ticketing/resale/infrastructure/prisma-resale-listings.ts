import { Injectable } from "@nestjs/common";

import type { FolieEventResaleListing as ListingRow } from "../../../../platform/database/client/client.js";
import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { RESALE_PRICES } from "../../../programme/channels/index.js";
import { oneOf } from "../../tickets/infrastructure/ticket.mapper.js";
import {
  ResaleListingReader,
  type SessionWithListings,
} from "../domain/ports/resale-listing.reader.js";
import {
  ResaleListingRepository,
  type ListingsScope,
} from "../domain/ports/resale-listing.repository.js";
import {
  ResaleListing,
  type ResaleListingSnapshot,
  type ResaleListingState,
} from "../domain/resale-listing.js";

const STATES: readonly ResaleListingState[] = ["listed", "withdrawn", "closed"];

function snapshotOf(row: ListingRow): ResaleListingSnapshot {
  return {
    ...row,
    price: oneOf(RESALE_PRICES, row.price, "folie_event.resale_listing.price"),
    state: oneOf(STATES, row.state, "folie_event.resale_listing.state"),
  };
}

@Injectable()
export class PrismaResaleListingRepository extends ResaleListingRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  /** `ON CONFLICT DO NOTHING` : l'unicité partielle refuse sans lever. */
  async add(listing: ResaleListing): Promise<boolean> {
    const { count } = await this.prisma.folieEventResaleListing.createMany({
      data: [listing.snapshot()],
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
    if (locked.length === 0) {
      return [];
    }
    const rows = await this.prisma.folieEventResaleListing.findMany({
      where: { id: { in: locked.map(({ id }) => id) } },
      orderBy: { id: "asc" },
    });
    return rows.map((row) => ResaleListing.restore(snapshotOf(row)));
  }

  async save(listing: ResaleListing): Promise<void> {
    const { id, state, settledAt } = listing.snapshot();
    await this.prisma.folieEventResaleListing.update({
      where: { id },
      data: { state, settledAt },
    });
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

  sessionsWithListings(): Promise<readonly SessionWithListings[]> {
    return this.prisma.folieEventResaleListing.findMany({
      where: { state: "listed" },
      distinct: ["sessionId"],
      orderBy: { sessionId: "asc" },
      select: { legalEntityId: true, eventId: true, sessionId: true },
    });
  }
}
