import type { SubstitutionReadPricing, SubstitutionSeenView } from "@lfd/contracts";

import type { DeliveredSupplementPlaced } from "../../../../orders/supplement/domain/ports/delivered-supplement.desk.js";
import {
  SubstitutionDesk,
  type SubstitutionArticles,
  type SubstitutionPreview,
  type SubstitutionRequest,
} from "../../../../delivery-notes/domain/ports/substitution.desk.js";

/** Ce que l'aperçu montre par défaut : le bon perd 2,00 € HT, les pains y sont ramenés au prix d'origine. */
export const SUBSTITUTION_SEEN: SubstitutionSeenView = {
  correction: { billableBeforeCents: 2_015, billableAfterCents: 1_804 },
  supplement: {
    totalHtCents: 200,
    totalCents: 211,
    unitPrices: [{ sku: "PAI", unitPriceMillicents: 200_000 }],
  },
  ceilingCents: 200,
  pricing: "as_ordered",
};

/** La passation de la commande ; comparée à rien d'autre qu'elle-même. */
const PRICED_AS_OF = new Date("2026-11-16T08:00:00.000Z");

/**
 * Le guichet du remplacement, joué : l'aperçu rend `answer`, le geste lève la
 * prochaine erreur de `failures`, sinon garde la demande et rend le complément.
 */
export class ScriptedSubstitutionDesk extends SubstitutionDesk {
  answer: SubstitutionPreview = {
    kind: "possible",
    seen: SUBSTITUTION_SEEN,
    noteNumber: "BL-142-1",
    correctionLines: [],
    receivedOn: "2026-11-19",
    pricedAsOf: PRICED_AS_OF,
    pricedToday: false,
    supplementLines: [],
    discountCents: 200,
    totalAfterCents: 2_015,
    withoutMoney: null,
  };
  readonly previews: {
    readonly orderId: string;
    readonly articles: SubstitutionArticles;
    readonly pricing: SubstitutionReadPricing;
  }[] = [];
  readonly requests: SubstitutionRequest[] = [];
  readonly failures: Error[] = [];

  preview(
    orderId: string,
    articles: SubstitutionArticles,
    pricing: SubstitutionReadPricing,
  ): Promise<SubstitutionPreview> {
    this.previews.push({ orderId, articles, pricing });
    return Promise.resolve(this.answer);
  }

  close(request: SubstitutionRequest): Promise<DeliveredSupplementPlaced> {
    const failure = this.failures.shift();
    if (failure !== undefined) {
      return Promise.reject(failure);
    }
    this.requests.push(request);
    return Promise.resolve({
      supplementOrderId: "ord_supplement",
      supplementOrderNumber: "ORD-160",
    });
  }
}
