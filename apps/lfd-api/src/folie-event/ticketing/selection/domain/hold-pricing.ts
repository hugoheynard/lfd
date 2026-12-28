import {
  priceSlices,
  resolveVatRate,
  type OpenSession,
} from "../../../programme/channels/index.js";
import type { AdmittedLine } from "../../registration/domain/sale-opening.js";
import type { RanksReached } from "../../seats/domain/ports/ranked-seat-stock.js";
import type { PricedSeats } from "./seat-hold.js";

/**
 * **Le prix des places qu'on garde** (`plan-e4.md`, § 5.5) : pour chaque
 * tarif, l'échelle lue à partir du rang déjà atteint (`GREATEST(high_water,
 * sold)`, lu sur la ligne verrouillée par la prise), à l'instant `at`. Une
 * prise à cheval sur une marche se coupe en deux gardes, chacune à son prix.
 * Le taux est celui que le tarif résout (`resolveVatRate`), figé avec le prix,
 * comme le plancher, sous lequel aucun code ne descend (`plan-e4.md`, § 5.6).
 */
export function pricedSeatsOf(
  open: OpenSession,
  lines: readonly AdmittedLine[],
  ranks: RanksReached,
  at: Date,
): readonly PricedSeats[] {
  return lines.flatMap(({ ticketTypeId, count }) => {
    const type = open.ticketTypes.find(({ id }) => id === ticketTypeId);
    if (type === undefined) {
      return [];
    }
    const ladder = { basePriceCents: type.priceCents, steps: type.steps };
    const vatRatePercent = resolveVatRate(open.payment, type)?.percent ?? null;
    return priceSlices(ladder, ranks.get(ticketTypeId) ?? 0, count, at).map((slice) => ({
      ticketTypeId,
      count: slice.count,
      unitPriceCents: slice.priceCents,
      vatRatePercent,
      priceRule: slice.rule,
      floorCents: type.floorCents,
    }));
  });
}
