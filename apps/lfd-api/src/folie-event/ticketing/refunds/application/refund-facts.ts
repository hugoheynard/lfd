import type { GuestFact } from "../../shared/application/guest-desk.js";
import type { RefundMade } from "./purchase-refunds.js";

const REFUNDED = "folie_event_purchase.refunded";
const PURCHASE_SUBJECT = "folie_event_purchase";

/** La commande par le repère de son événement, le montant et la portée ; jamais qui l'a payée. */
export function refundFactOf({ decision, eventNumber }: RefundMade): GuestFact {
  const { purchaseId, legalEntityId, eventId, reason, scope, lines } = decision.snapshot();
  return {
    type: REFUNDED,
    subjectType: PURCHASE_SUBJECT,
    subjectId: purchaseId,
    subjectLabel: eventNumber,
    legalEntityId,
    details: {
      eventId,
      decisionId: decision.id,
      reason,
      scope,
      tickets: lines.length,
      amountCents: decision.rendersRemainder ? null : decision.amountCents,
    },
  };
}
