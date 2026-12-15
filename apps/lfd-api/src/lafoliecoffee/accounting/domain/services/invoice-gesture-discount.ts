import type { OrderLineGestureView } from "@lfd/contracts";

import type { InvoicePriceDiscount } from "../../../../invoicing/channels/body/index.js";
import {
  gestureMention,
  promotionBeforeGestureMention,
} from "../../../orders/supplement/domain/services/gesture-wording.js";

/**
 * **La remise de ligne d'un article à geste commercial**
 * (`documentation/comptabilite/facturation/plan-geste-commercial.md`, § 5) —
 * pur.
 *
 * Le Factur-X n'a qu'un rabais unitaire par ligne (BT-147) : le brut
 * (BT-148) reste le prix d'AVANT la promotion quand il y en a une — sinon le
 * prix d'avant le geste —, et l'écart brut − net couvre la promotion ET le
 * geste. Les motifs disent les deux, dans l'ordre où ils ont agi : la
 * promotion avec sa propre part, puis le geste. Le motif interne du geste
 * n'en fait jamais partie.
 *
 * @param promotion la remise de la promotion lue contre le prix d'avant le
 *   geste (`promotionPriceDiscountOf`), `null` sans promotion à chiffrer.
 */
export function gesturePriceDiscountOf(
  promotion: InvoicePriceDiscount | null,
  gesture: OrderLineGestureView,
): InvoicePriceDiscount {
  const said = gestureMention(gesture);
  if (promotion === null) {
    return { grossUnitPriceMillicents: gesture.chainUnitMillicents, labels: [said] };
  }
  return {
    grossUnitPriceMillicents: promotion.grossUnitPriceMillicents,
    labels: [
      promotionBeforeGestureMention(
        promotion.labels,
        promotion.grossUnitPriceMillicents,
        gesture.chainUnitMillicents,
      ),
      said,
    ],
  };
}
