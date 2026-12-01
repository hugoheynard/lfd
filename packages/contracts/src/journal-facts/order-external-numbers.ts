import { z } from "zod";

import { fact, namedOrBare, payload, ref, subjectLabel } from "./fact.js";

/**
 * **La référence de commande donnée par le client, corrigée** (plan
 * `documentation/commandes/passation/reference-de-commande-du-client.md`, § 3
 * et § 3) — par l'équipe ou par le client lui-même, tant que la comptabilité
 * n'a pas pris la commande. Le sujet est le client, comme `order.revised` ;
 * `before` et `after` disent la référence d'avant et d'après (`null` =
 * aucune). L'équipe : `correctedBy` ; le client : `correctedBy: null` et
 * `correctedByCustomer`.
 */
export const ORDER_EXTERNAL_NUMBER_FACTS = {
  "order.external_number_corrected": fact(
    payload({
      subjectLabel: subjectLabel().optional(),
      orderId: ref("order"),
      orderNumber: z.string(),
      correctedBy: namedOrBare("staff_user").nullable(),
      correctedByCustomer: namedOrBare("user").optional(),
      before: z.string().nullable(),
      after: z.string().nullable(),
    }),
  ),
};
