import type { AdminPlaceOrderPayload } from "@lfd/contracts";

import type { Order } from "../../domain/entities/order.js";
import type { PayerCommitmentRequirements } from "../../domain/ports/payer-commitment-requirements.js";
import { PRIVATE_PAYER } from "../../domain/services/budget-commitment-rule.js";

/**
 * **« Facturer à part » dès la saisie de l'équipe** — les refus du geste sur
 * une commande passée, avant le règlement et le lien. Non demandé, rien n'est
 * lu : la commande ira sur la facture habituelle du client.
 */
export async function takeInvoiceSeparation(
  order: Order,
  payload: Pick<AdminPlaceOrderPayload, "separateInvoice" | "settlement">,
  requirements: PayerCommitmentRequirements,
): Promise<void> {
  if (payload.separateInvoice !== true) {
    return;
  }
  const payerId = order.billedCompanyId;
  const terms = payerId === null ? PRIVATE_PAYER : await requirements.of(payerId);
  order.separateInvoice(payload.settlement === "account", terms);
}
