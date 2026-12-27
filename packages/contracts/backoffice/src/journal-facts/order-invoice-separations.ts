import { z } from "zod";

import { fact, namedOrBare, payload, ref, subjectLabel } from "./fact.js";

/**
 * **Une commande facturée à part, ou rendue à la facture habituelle, par
 * l'équipe** (plan
 * `documentation/comptabilite/facturation/plan-facturer-une-commande-a-part.md`,
 * § 4.2) — tant qu'elle n'est pas facturée. Le sujet est le client, comme
 * `order.revised`.
 */
export const ORDER_INVOICE_SEPARATION_FACTS = {
  "order.invoice_separation_changed": fact(
    payload({
      subjectLabel: subjectLabel().optional(),
      orderId: ref("order"),
      orderNumber: z.string(),
      changedBy: namedOrBare("staff_user"),
      /** `true` : à part ; `false` : la facture habituelle. */
      separate: z.boolean(),
    }),
  ),
};
