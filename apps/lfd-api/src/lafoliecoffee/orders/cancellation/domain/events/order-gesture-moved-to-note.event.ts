import type { JournaledEvent, JournalFact } from "../../../../../platform/journal/journal-fact.js";

/** Ce que le fait dit d'un complément ramené sur le bon de son origine. */
export interface GestureMovedToNoteFact {
  readonly orderId: string;
  readonly orderNumber: string;
  readonly originOrderId: string;
  readonly originOrderNumber: string;
  readonly proposalId: string;
  /** Ce que le complément facturait, en centimes. */
  readonly totalHtCents: number;
  readonly totalCents: number;
}

/**
 * **« Ce geste commercial est ramené sur le bon de sa commande »** — écrit au
 * journal dans l'unité de la revue. Le sujet est le complément, annulé en
 * doublon de son origine. Le SEUL fait de cette annulation : `order.cancelled`
 * ne part pas, parce que personne n'a rien annulé ni rendu.
 */
export class OrderGestureMovedToNoteEvent implements JournaledEvent {
  constructor(readonly fact: GestureMovedToNoteFact) {}

  journalFact(): JournalFact {
    const { fact } = this;
    return {
      type: "order.gesture_moved_to_note",
      subjectType: "order",
      subjectId: fact.orderId,
      payload: {
        subjectLabel: fact.orderNumber,
        origin: { id: fact.originOrderId, name: fact.originOrderNumber },
        proposalId: fact.proposalId,
        totalHtCents: fact.totalHtCents,
        totalCents: fact.totalCents,
      },
    };
  }
}
