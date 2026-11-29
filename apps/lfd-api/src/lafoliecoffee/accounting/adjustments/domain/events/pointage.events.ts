import type { JournaledEvent, JournalFact } from "../../../../../platform/journal/journal-fact.js";
import type { PointageRetractionCause } from "../entities/order-pointage.js";

/** Le nom du réglage, tel que le journal le cite : une ligne unique n'en a pas d'autre. */
const HOLD_LABEL = "Le pointage retient la facture";

/**
 * Des bons d'un payeur pointés en un geste, pour une clôture. Un seul fait
 * par geste : « qui a vu quoi, quand » se lit sur une ligne.
 */
export class OrdersPointedEvent implements JournaledEvent {
  constructor(
    readonly payer: { readonly id: string; readonly name: string },
    readonly periodClosesAt: Date,
    readonly orderReferences: readonly string[],
    readonly note: string,
  ) {}

  journalFact(): JournalFact {
    return {
      type: "order_pointage.pointed",
      subjectType: "company",
      subjectId: this.payer.id,
      payload: {
        subjectLabel: this.payer.name,
        periodClosesAt: this.periodClosesAt.toISOString(),
        orders: [...this.orderReferences],
        note: this.note,
      },
    };
  }
}

/** Le pointage d'un bon ne vaut plus : dépointé à la main, ou tombé tout seul. */
export class PointageRetractedEvent implements JournaledEvent {
  constructor(
    readonly orderId: string,
    readonly orderReference: string,
    readonly cause: PointageRetractionCause,
  ) {}

  journalFact(): JournalFact {
    return {
      type: "order_pointage.retracted",
      subjectType: "order",
      subjectId: this.orderId,
      payload: { subjectLabel: this.orderReference, cause: this.cause },
    };
  }
}

/**
 * « Le pointage retient la facture », allumé ou éteint. Un réglage qui
 * retient des factures se trace : « qui l'a éteint » est la première question
 * le jour où une facture est partie sans pointage.
 */
export class PointageHoldSetEvent implements JournaledEvent {
  constructor(
    readonly from: boolean | null,
    readonly to: boolean,
    readonly enabledFrom: Date,
  ) {}

  journalFact(): JournalFact {
    return {
      type: "accounting_settings.pointage_hold_set",
      subjectType: "accounting_settings",
      subjectId: "pointage",
      payload: {
        subjectLabel: HOLD_LABEL,
        from: this.from,
        to: this.to,
        enabledFrom: this.enabledFrom.toISOString(),
      },
    };
  }
}
