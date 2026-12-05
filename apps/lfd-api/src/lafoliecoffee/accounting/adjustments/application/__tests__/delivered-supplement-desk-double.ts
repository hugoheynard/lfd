import type { DeliveredSupplementSeenView } from "@lfd/contracts";

import {
  DeliveredSupplementDesk,
  type DeliveredSupplementPlaced,
  type DeliveredSupplementPreview,
  type DeliveredSupplementRequest,
} from "../../../../orders/supplement/domain/ports/delivered-supplement.desk.js";
import type { SupplementRequestLine } from "../../../../orders/supplement/domain/services/supplement-basis.js";

/** Ce que l'aperçu montre par défaut : deux croissants à 1,70 € HT, 3,59 € TTC. */
export const SUPPLEMENT_SEEN: DeliveredSupplementSeenView = {
  totalHtCents: 340,
  totalCents: 359,
  unitPrices: [{ sku: "CRO", unitPriceMillicents: 170_000 }],
};

/** La passation de l'origine ; comparée à rien d'autre qu'elle-même. */
const PRICED_AS_OF = new Date("2026-11-16T08:00:00.000Z");

/**
 * Le guichet du complément, joué : l'aperçu rend `answer`, le geste lève la
 * prochaine erreur de `failures`, sinon garde la demande et rend le complément.
 */
export class ScriptedSupplementDesk extends DeliveredSupplementDesk {
  answer: DeliveredSupplementPreview = {
    kind: "possible",
    seen: SUPPLEMENT_SEEN,
    originOrderNumber: "ORD-142",
    receivedOn: "2026-11-19",
    pricedAsOf: PRICED_AS_OF,
    pricedToday: false,
    lines: [],
    discountCents: 0,
    withoutMoney: null,
  };
  readonly previews: {
    readonly orderId: string;
    readonly lines: readonly SupplementRequestLine[];
  }[] = [];
  readonly requests: DeliveredSupplementRequest[] = [];
  readonly failures: Error[] = [];

  preview(
    orderId: string,
    lines: readonly SupplementRequestLine[],
  ): Promise<DeliveredSupplementPreview> {
    this.previews.push({ orderId, lines });
    return Promise.resolve(this.answer);
  }

  close(request: DeliveredSupplementRequest): Promise<DeliveredSupplementPlaced> {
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
