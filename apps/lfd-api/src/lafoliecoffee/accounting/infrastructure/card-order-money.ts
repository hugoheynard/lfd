import type { CardSettlementPosition } from "../../../payment/channels/requests/index.js";
import type { CardOrderMoney } from "../domain/services/card-invoicing.js";

/**
 * L'argent d'une commande, tel que la facture carte et la vente à un
 * particulier le jugent : une seule traduction de la position du bloc
 * `payment`.
 */
export function cardOrderMoneyOf(
  position: CardSettlementPosition | undefined,
): CardOrderMoney & { readonly refundedCents: number } {
  const adjustments = (position?.openRequests ?? []).filter(
    (request) => request.nature === "adjustment",
  );
  return {
    chargedCents: position?.chargedCents ?? 0,
    refundedCents: position?.refundedCents ?? 0,
    adjustmentRefundedCents: position?.refundedByNature.adjustment ?? 0,
    adjustmentPending: adjustments.some(
      (request) => request.state === "to_issue" || request.state === "issued",
    ),
    adjustmentStopped: adjustments.some((request) => request.state === "stopped"),
  };
}
