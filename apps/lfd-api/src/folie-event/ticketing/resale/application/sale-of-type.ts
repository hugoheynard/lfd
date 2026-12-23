import { resolveVatRate, type OpenSession } from "../../../programme/channels/index.js";
import type { ResaleOfType } from "../domain/resale-listing.js";

/** Un tarif retiré ne se montre pas plus qu'un tarif caché. */
export function saleOfType(open: OpenSession | null, ticketTypeId: string): ResaleOfType {
  const type = open?.ticketTypes.find(({ id }) => id === ticketTypeId);
  return open === null || type === undefined
    ? { hidden: true, vatRatePercent: null }
    : { hidden: type.hidden, vatRatePercent: resolveVatRate(open.payment, type)?.percent ?? null };
}
