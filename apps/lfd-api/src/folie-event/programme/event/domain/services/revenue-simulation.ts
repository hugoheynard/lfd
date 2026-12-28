import type { EventContent } from "../entities/event-content.js";
import { priceSlices, type PriceSlice } from "../entities/price-ladder.js";
import { totalCapacity } from "../entities/session-list.js";
import { resolveVatRate } from "../entities/vat-resolution.js";
import type { VatRate } from "../value-objects/vat-rate.js";

/** Ce qu'un tarif rapporterait vendu jusqu'au bout, place par place. */
export interface TicketTypeRevenue {
  readonly ticketTypeId: string;
  readonly name: string;
  /** Son quota, sinon la jauge de toutes les séances. */
  readonly seats: number;
  readonly vatRate: VatRate | null;
  readonly revenueCents: number;
  readonly slices: readonly PriceSlice[];
}

/**
 * **« Si tout se vend, la recette est de… »** (`plan-e4.md`, § 5.5) : chaque
 * tarif vendu de sa première place jusqu'à son quota, ou à la jauge de toutes
 * les séances, au prix que donnerait l'échelle à l'instant `now`. Le même
 * calcul que la garde (`priceSlices`), sans rien écrire.
 *
 * Des tarifs sans quota partagent la même jauge : chacun est compté comme
 * s'il la prenait seul, et le total les additionne.
 */
export function simulateRevenue(
  { sessions, ticketTypes, payment }: Pick<EventContent, "sessions" | "ticketTypes" | "payment">,
  now: Date,
): readonly TicketTypeRevenue[] {
  const capacity = totalCapacity(sessions);
  return ticketTypes.map((type) => {
    const seats = Math.min(type.quota ?? capacity, capacity);
    const slices = priceSlices(
      { basePriceCents: type.priceCents, steps: type.steps },
      0,
      seats,
      now,
    );
    return {
      ticketTypeId: type.id,
      name: type.name.fr,
      seats,
      vatRate: resolveVatRate(payment, type),
      revenueCents: slices.reduce((sum, slice) => sum + slice.count * slice.priceCents, 0),
      slices,
    };
  });
}
