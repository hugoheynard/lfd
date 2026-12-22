import type { JournalFact, JournaledEvent } from "../../../../../platform/journal/journal-fact.js";
import type { RetailSale } from "../entities/retail-sale.js";

/** Les faits de la vente portent sur la COMMANDE, nommée par son numéro. */
const ORDER_SUBJECT = "order";

/** Ce qu'un passage a ajouté à la vente, dans l'ordre où c'est arrivé. */
export function retailSaleFacts(sale: RetailSale): readonly JournalFact[] {
  const { orderId, orderNumber, amounts, settledOn, recordedByStaffId } = sale.toState();
  const subject = { subjectType: ORDER_SUBJECT, subjectId: orderId };
  const movements = sale.newMovements.map((movement): JournalFact => ({
    ...subject,
    type:
      movement.kind === "refund"
        ? "order.retail_sale_refunded"
        : "order.retail_sale_refund_cancelled",
    payload: { subjectLabel: orderNumber, amountCents: movement.amounts.ttcCents },
  }));
  return sale.isNew
    ? [
        {
          ...subject,
          type:
            recordedByStaffId === undefined
              ? "order.retail_sale_recorded"
              : "order.retail_sale_recorded_by_hand",
          payload: { subjectLabel: orderNumber, ttcCents: amounts.ttcCents, settledOn },
        },
        ...movements,
      ]
    : movements;
}

/** La vente reste à reprendre. */
export function retailSaleUnrecordedFact(
  orderId: string,
  orderNumber: string,
  message: string,
): JournalFact {
  return {
    type: "order.retail_sale_unrecorded",
    subjectType: ORDER_SUBJECT,
    subjectId: orderId,
    payload: { subjectLabel: orderNumber, message },
  };
}

/** La date de départ d'une société est posée, changée ou retirée. */
export class RetailSalesStartSetEvent implements JournaledEvent {
  constructor(
    readonly legalEntityId: string,
    readonly entityName: string,
    readonly startsOn: string | null,
  ) {}

  journalFact(): JournalFact {
    return {
      type: "legal_entity.retail_sales_start_set",
      subjectType: "legal_entity",
      subjectId: this.legalEntityId,
      payload: { subjectLabel: this.entityName, startsOn: this.startsOn },
    };
  }
}
