import type { JournaledEvent, JournalFact } from "../../../../platform/journal/journal-fact.js";
import type { SeenGesture } from "../services/review-gestures-seen.js";

/** Ce que le fait dit des gestes d'un bon : leur état avant et après, en entier. */
export interface GesturesChangedFact {
  readonly orderId: string;
  readonly orderNumber: string;
  readonly proposalId: string;
  readonly before: readonly SeenGesture[];
  readonly after: readonly SeenGesture[];
}

/**
 * **« Les gestes commerciaux du bon ont changé »** (`plan-geste-sur-le-bon.md`,
 * § 5) — posés, modifiés ou retirés, écrit au journal dans l'unité de la revue,
 * à côté de `order.delivered_corrected` qui dit le livré et les montants. Une
 * revue qui garde les gestes en place ne l'émet pas.
 */
export class OrderGesturesChangedEvent implements JournaledEvent {
  constructor(readonly fact: GesturesChangedFact) {}

  journalFact(): JournalFact {
    const { fact } = this;
    return {
      type: "order.gestures_changed",
      subjectType: "order",
      subjectId: fact.orderId,
      payload: {
        subjectLabel: fact.orderNumber,
        proposalId: fact.proposalId,
        before: fact.before.map(journaledOf),
        after: fact.after.map(journaledOf),
      },
    };
  }
}

function journaledOf(gesture: SeenGesture) {
  return {
    sku: gesture.sku,
    quantity: gesture.quantity,
    mode: gesture.mode,
    ...(gesture.value === null ? {} : { value: gesture.value }),
    chainUnitMillicents: gesture.chainUnitMillicents,
    unitPriceMillicents: gesture.unitPriceMillicents,
    reasonCode: gesture.reasonCode,
    ...(gesture.reasonNote === "" ? {} : { reasonNote: gesture.reasonNote }),
  };
}
