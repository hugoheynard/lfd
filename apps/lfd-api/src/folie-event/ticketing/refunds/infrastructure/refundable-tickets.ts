import type { Prisma } from "../../../../platform/database/client/client.js";
import { MONEY_KEPT } from "../domain/refund-decision.js";

/**
 * Les billets payés d'une soirée qui se rendent encore, en SQL : le même
 * jugement que `refundBlockOf` — d'une commande payée, sans ligne de
 * remboursement, valides ou annulés l'argent gardé. Un billet entré reste.
 */
export function refundableTicketsOf(
  eventId: string,
  legalEntityId: string,
): Prisma.FolieEventTicketWhereInput {
  return {
    eventId,
    legalEntityId,
    purchase: { is: { state: "paid", legalEntityId } },
    refundLine: { is: null },
    OR: [{ state: "valid" }, { state: "cancelled", cancellationReason: { in: [...MONEY_KEPT] } }],
  };
}
