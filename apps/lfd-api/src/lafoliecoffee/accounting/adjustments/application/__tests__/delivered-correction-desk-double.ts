import type { DepartingQuantity } from "../../../../orders/domain/entities/shortfall-decision.js";
import {
  DeliveredCorrectionDesk,
  type DeliveredCorrectionPreview,
  type DeliveredCorrectionRequest,
} from "../../../../delivery-notes/domain/ports/delivered-correction.desk.js";

/** Ce que l'aperçu montre par défaut : le bon remis à 20,15 €, corrigé à 15,93 €. */
export const DELIVERED_SEEN = { billableBeforeCents: 2_015, billableAfterCents: 1_593 } as const;

/**
 * Le guichet du livré corrigé, joué : l'aperçu rend `answer`, le geste lève
 * la prochaine erreur de `failures`, sinon garde la demande.
 */
export class ScriptedDeliveredDesk extends DeliveredCorrectionDesk {
  answer: DeliveredCorrectionPreview = {
    kind: "correctable",
    noteNumber: "BL-42-1",
    seen: DELIVERED_SEEN,
    lines: [],
    withoutMoney: null,
  };
  readonly previews: {
    readonly orderId: string;
    readonly departing: readonly DepartingQuantity[];
  }[] = [];
  readonly requests: DeliveredCorrectionRequest[] = [];
  readonly failures: Error[] = [];

  preview(
    orderId: string,
    departing: readonly DepartingQuantity[],
  ): Promise<DeliveredCorrectionPreview> {
    this.previews.push({ orderId, departing });
    return Promise.resolve(this.answer);
  }

  close(request: DeliveredCorrectionRequest): Promise<void> {
    const failure = this.failures.shift();
    if (failure !== undefined) {
      return Promise.reject(failure);
    }
    this.requests.push(request);
    return Promise.resolve();
  }
}
