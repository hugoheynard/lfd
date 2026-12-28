import type { FolieEventResaleListing as ListingRow } from "../../../../platform/database/client/client.js";
import { RESALE_PRICES } from "../../../programme/channels/index.js";
import { oneOf } from "../../tickets/infrastructure/ticket.mapper.js";
import type { ResaleListingSnapshot, ResaleListingState } from "../domain/resale-listing.js";

const STATES: readonly ResaleListingState[] = ["listed", "withdrawn", "closed", "sold"];

/** Une garde qui tient encore son annonce. */
export const LIVE_HOLD = { state: { in: ["held", "paying"] } };

/** Une ligne `folie_event.resale_listing` relue ; une valeur inconnue est une corruption. */
export function listingSnapshotOf(row: ListingRow): ResaleListingSnapshot {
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
