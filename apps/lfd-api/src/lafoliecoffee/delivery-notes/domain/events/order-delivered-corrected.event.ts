import type { JournaledEvent, JournalFact } from "../../../../platform/journal/journal-fact.js";
import type { DepartingQuantity } from "../../../orders/domain/entities/shortfall-decision.js";

/** Ce que le fait dit d'une correction validée. */
export interface DeliveredCorrectedFact {
  readonly orderId: string;
  readonly orderNumber: string;
  readonly proposalId: string;
  readonly noteNumber: string;
  readonly contentVersion: number;
  readonly departing: readonly DepartingQuantity[];
  readonly billableBeforeCents: number;
  readonly billableAfterCents: number;
  readonly reasonCode: string;
  readonly reason: string;
  /** Une correction vivante a été remplacée. */
  readonly replaced: boolean;
}

/**
 * **« Le livré du bon remis est corrigé »** (`plan-pointage-avant-facture.md`,
 * §§ 33 et 34) — écrit au journal dans l'unité de la correction : le bon et
 * sa version neuve, ce qui est vraiment parti, le montant facturable avant et
 * après. Il ne se présente jamais comme un départ incomplet : aucun abonné du
 * départ incomplet ne l'écoute.
 */
export class OrderDeliveredCorrectedEvent implements JournaledEvent {
  constructor(readonly fact: DeliveredCorrectedFact) {}

  journalFact(): JournalFact {
    const { fact } = this;
    return {
      type: "order.delivered_corrected",
      subjectType: "order",
      subjectId: fact.orderId,
      payload: {
        subjectLabel: fact.orderNumber,
        proposalId: fact.proposalId,
        noteNumber: fact.noteNumber,
        contentVersion: fact.contentVersion,
        departing: fact.departing.map(({ sku, quantity }) => ({ sku, quantity })),
        billableBeforeCents: fact.billableBeforeCents,
        billableAfterCents: fact.billableAfterCents,
        reasonCode: fact.reasonCode,
        reason: fact.reason,
        replaced: fact.replaced,
      },
    };
  }
}
