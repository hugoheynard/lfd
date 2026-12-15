import type { JournaledEvent, JournalFact } from "../../../../platform/journal/journal-fact.js";

/** Un article d'un geste commercial, tel que le fait le garde. */
export interface RecordedGestureLine {
  readonly sku: string;
  readonly quantity: number;
  readonly mode: "offered" | "percent" | "unit_price";
  /** Points de base d'un `percent`, millicentimes d'un `unit_price` ; absent d'un `offered`. */
  readonly value?: number;
  /** Le prix de la commande avant le geste, HT, en millicentimes. */
  readonly chainUnitMillicents: number;
  /** Le prix après le geste, HT, en millicentimes. */
  readonly unitPriceMillicents: number;
  readonly reasonCode: string;
}

/** Ce que le fait dit d'un geste commercial validé. */
export interface GestureRecordedFact {
  readonly originOrderId: string;
  readonly originOrderNumber: string;
  readonly supplementOrderId: string;
  readonly supplementOrderNumber: string;
  readonly proposalId: string;
  readonly lines: readonly RecordedGestureLine[];
  /** Le complément « geste », HT et TTC : zéro pour des articles offerts. */
  readonly totalHtCents: number;
  readonly totalCents: number;
}

/**
 * **« Un geste commercial est fait sur une commande remise »**
 * (`plan-geste-commercial.md`, § 6) — écrit au journal dans l'unité de la
 * revue, avec le bon corrigé et le complément « geste ». Le sujet est la
 * commande d'ORIGINE, celle dont la ligne est réduite ; le complément qui
 * porte les articles est nommé.
 */
export class OrderGestureRecordedEvent implements JournaledEvent {
  constructor(readonly fact: GestureRecordedFact) {}

  journalFact(): JournalFact {
    const { fact } = this;
    return {
      type: "order.gesture_recorded",
      subjectType: "order",
      subjectId: fact.originOrderId,
      payload: {
        subjectLabel: fact.originOrderNumber,
        supplement: { id: fact.supplementOrderId, name: fact.supplementOrderNumber },
        proposalId: fact.proposalId,
        lines: fact.lines.map((line) => ({
          sku: line.sku,
          quantity: line.quantity,
          mode: line.mode,
          ...(line.value === undefined ? {} : { value: line.value }),
          chainUnitMillicents: line.chainUnitMillicents,
          unitPriceMillicents: line.unitPriceMillicents,
          reasonCode: line.reasonCode,
        })),
        totalHtCents: fact.totalHtCents,
        totalCents: fact.totalCents,
      },
    };
  }
}
