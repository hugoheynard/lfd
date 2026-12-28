import {
  priceSlices,
  resolveVatRate,
  type OpenSession,
} from "../../../programme/channels/index.js";
import type { ResaleOfType } from "../domain/resale-listing.js";
import type { TypeOnSale } from "../domain/resale-terms.js";

/** Un tarif retiré ne se montre pas plus qu'un tarif caché. */
export function saleOfType(open: OpenSession | null, ticketTypeId: string): ResaleOfType {
  const type = open?.ticketTypes.find(({ id }) => id === ticketTypeId);
  return open === null || type === undefined
    ? { hidden: true, vatRatePercent: null }
    : { hidden: type.hidden, vatRatePercent: resolveVatRate(open.payment, type)?.percent ?? null };
}

/**
 * Le prix de la prochaine place à ce tarif, après le rang `reached`, et son
 * taux : la même échelle que la garde qui facture (`hold-pricing.ts`). `null` :
 * le tarif n'existe plus.
 */
export function typeOnSaleOf(
  open: OpenSession,
  ticketTypeId: string,
  reached: number,
  at: Date,
): TypeOnSale | null {
  const type = open.ticketTypes.find(({ id }) => id === ticketTypeId);
  if (type === undefined) {
    return null;
  }
  const ladder = { basePriceCents: type.priceCents, steps: type.steps };
  const currentCents = priceSlices(ladder, reached, 1, at)[0]?.priceCents ?? type.priceCents;
  return { currentCents, vatRatePercent: resolveVatRate(open.payment, type)?.percent ?? null };
}
