import { columnsOfDiscount } from "./promo-discount.js";
import type { PromoCodeSnapshot } from "./promo-code.js";

/** Les faits d'un code promo au journal (`plan-e4.md`, § 5.6). Des valeurs écrites. */
export const PROMO_CODE_FACTS = {
  declared: "folie_event_promo_code.declared",
  revised: "folie_event_promo_code.revised",
  archived: "folie_event_promo_code.archived",
} as const;

export const PROMO_CODE_SUBJECT = "folie_event_promo_code";

/** Les réglages d'un code tels que le journal les garde, après le geste. */
export function promoCodeDetails(
  code: PromoCodeSnapshot,
  number: string,
): Readonly<Record<string, unknown>> {
  return {
    eventId: code.eventId,
    number,
    ...columnsOfDiscount(code.discount),
    ticketTypeIds: code.ticketTypeIds,
    maxUses: code.maxUses,
    validFrom: code.validFrom?.toISOString() ?? null,
    validUntil: code.validUntil?.toISOString() ?? null,
  };
}
