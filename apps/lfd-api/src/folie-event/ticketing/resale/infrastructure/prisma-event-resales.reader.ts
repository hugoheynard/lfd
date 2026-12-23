import { Injectable } from "@nestjs/common";

import type { Prisma } from "../../../../platform/database/client/client.js";
import { PrismaService } from "../../../../platform/database/prisma.service.js";
import { ticketSnapshotOf } from "../../tickets/infrastructure/ticket.mapper.js";
import {
  EventResalesReader,
  type EventResale,
  type EventResalesPage,
  type EventResalesSearch,
} from "../domain/ports/event-resales.reader.js";
import { LIVE_HOLD, listingSnapshotOf } from "./resale-listing.mapper.js";

const WITH_PEOPLE = {
  ticket: true,
  soldPurchase: { select: { name: true } },
  refundDecision: { select: { id: true } },
  holds: {
    where: LIVE_HOLD,
    select: { selection: { select: { expiresAt: true, payingUntil: true } } },
  },
} satisfies Prisma.FolieEventResaleListingInclude;

type ResaleRow = Prisma.FolieEventResaleListingGetPayload<{ include: typeof WITH_PEOPLE }>;

/**
 * Deux lectures à la suite, celles en vente puis les autres : chacune a son ordre,
 * et une page peut tenir de l'une et de l'autre.
 */
@Injectable()
export class PrismaEventResalesReader extends EventResalesReader {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async page({
    eventId,
    legalEntityId,
    offset,
    limit,
  }: EventResalesSearch): Promise<EventResalesPage> {
    const listed = { eventId, legalEntityId, state: "listed" };
    const settled = { eventId, legalEntityId, state: { not: "listed" } };
    const listings = this.prisma.folieEventResaleListing;
    const listedCount = await listings.count({ where: listed });
    const settledCount = await listings.count({ where: settled });
    const first = await listings.findMany({
      where: listed,
      include: WITH_PEOPLE,
      orderBy: [{ listedAt: "asc" }, { id: "asc" }],
      skip: offset,
      take: limit,
    });
    const then = await listings.findMany({
      where: settled,
      include: WITH_PEOPLE,
      orderBy: [{ settledAt: "desc" }, { id: "desc" }],
      skip: Math.max(0, offset - listedCount),
      take: limit - first.length,
    });
    return { total: listedCount + settledCount, resales: [...first, ...then].map(resaleOf) };
  }
}

function resaleOf({ ticket, soldPurchase, refundDecision, holds, ...row }: ResaleRow): EventResale {
  const { code, holderName, holderEmail, print } = ticketSnapshotOf(ticket);
  const selection = holds[0]?.selection;
  return {
    listing: listingSnapshotOf(row),
    sellerName: holderName,
    sellerEmail: holderEmail,
    ticketCode: code,
    ticketTypeName: print.ticketTypeName,
    startsAt: print.startsAt,
    heldUntil: selection === undefined ? null : (selection.payingUntil ?? selection.expiresAt),
    buyerName: soldPurchase?.name ?? null,
    refunded: refundDecision !== null,
  };
}
