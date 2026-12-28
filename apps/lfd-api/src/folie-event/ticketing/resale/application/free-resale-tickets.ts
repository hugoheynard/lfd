import { Injectable } from "@nestjs/common";

import {
  ResaleTicketsOnSale,
  type ResaleTickets,
  type ResaleTypeOnSale,
} from "../../channels/resale-tickets.js";
import { ResaleListingReader } from "../domain/ports/resale-listing.reader.js";
import { sellablePriceOf } from "../domain/resale-terms.js";

/** Le même jugement que la garde (`sellablePriceOf`) : la page ne promet rien qu'elle refuserait. */
@Injectable()
export class FreeResaleTickets extends ResaleTicketsOnSale {
  constructor(private readonly listings: ResaleListingReader) {
    super();
  }

  async of(
    event: { readonly eventId: string; readonly legalEntityId: string },
    types: readonly ResaleTypeOnSale[],
  ): Promise<readonly ResaleTickets[]> {
    const groups = new Map<string, ResaleTickets>();
    for (const listing of await this.listings.freeOf(event)) {
      const { sessionId, ticketTypeId } = listing;
      const type = types.find((candidate) => candidate.ticketTypeId === ticketTypeId);
      const priceCents = type === undefined ? null : sellablePriceOf(listing, type);
      if (priceCents === null) {
        continue;
      }
      const key = `${sessionId}:${ticketTypeId}`;
      const known = groups.get(key) ?? { sessionId, ticketTypeId, count: 0, priceCents };
      groups.set(key, { ...known, count: known.count + 1 });
    }
    return [...groups.values()];
  }
}
