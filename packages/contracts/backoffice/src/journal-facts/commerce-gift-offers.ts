import { z } from "zod";

import {
  changes,
  count,
  fact,
  instant,
  payload,
  subjectLabel,
  type JournalFactFamily,
} from "./fact.js";

/**
 * **Les offres cadeau** (`documentation/promotions/plan-cadeaux-de-commande.md`).
 * Écrits par les handlers de `lafoliecoffee/order-gifts/`, par `publishTraced`.
 * Rangés dans la famille `commerce`, comme les formules : ce que la boutique
 * propose.
 *
 * Le sujet est l'offre (`order_gift_offer`), son `subjectId` son identifiant ;
 * `subjectLabel` le nom de l'article offert au moment du geste.
 */

const terms = {
  itemSku: z.string(),
  rule: z.enum(["per_item", "per_order"]),
  orderLimit: count(),
  maxGifts: count().nullable(),
  audience: z.enum(["pro", "public", "both"]),
  operationKey: z.string(),
  startsAt: instant(),
  endsAt: instant().nullable(),
};

/** Le geste nu : l'offre seule, nommée. */
const named = () => fact(payload({ subjectLabel: subjectLabel() }));

export const COMMERCE_GIFT_OFFER_FACTS = {
  /** Créée : tout ce qu'elle dit à sa naissance. */
  "order_gift_offer.created": fact(payload({ subjectLabel: subjectLabel(), ...terms })),
  /** Modifiée : le diff seul. */
  "order_gift_offer.edited": fact(
    payload({ subjectLabel: subjectLabel(), changes: changes(terms) }),
  ),
  /** Suspendue : elle ne s'ajoute plus à aucune commande, celles qui l'ont la gardent. */
  "order_gift_offer.paused": named(),
  "order_gift_offer.resumed": named(),
  /** Archivée : elle ne rouvre plus. */
  "order_gift_offer.archived": named(),
} as const satisfies JournalFactFamily;
