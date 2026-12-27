import type { DurableEvent, DurableFact } from "../../../../platform/outbox/durable-event.js";
import { TechnicalError } from "../../../../platform/shared/errors/app-error.js";

/** Nom stable du fait : une valeur écrite, elle ne se renomme que par migration. */
export const ORDER_INVOICE_SEPARATION_CHANGED = "order.invoice_separation_changed";

/**
 * **« La commande est facturée à part », ou rendue à la facture habituelle** —
 * écrit dans la boîte d'envoi, dans la transaction du geste : qui, dans quel
 * sens, et les commandes qui ont suivi. Clé `…:<orderId>:<changeId>` : chaque
 * changement est un geste.
 */
export class OrderInvoiceSeparationChangedEvent implements DurableEvent {
  constructor(
    readonly changeId: string,
    readonly orderId: string,
    readonly orderNumber: string,
    readonly placedByUserId: string,
    readonly changedByStaffId: string,
    /** `true` : mise à part ; `false` : rendue à la facture habituelle. */
    readonly separate: boolean,
    /** Ses compléments et reliquats qui ont changé de facture avec elle. */
    readonly followingOrderIds: readonly string[],
  ) {}

  durableFact(): DurableFact {
    return {
      type: ORDER_INVOICE_SEPARATION_CHANGED,
      key: `${ORDER_INVOICE_SEPARATION_CHANGED}:${this.orderId}:${this.changeId}`,
      payload: {
        changeId: this.changeId,
        orderId: this.orderId,
        orderNumber: this.orderNumber,
        placedByUserId: this.placedByUserId,
        changedByStaffId: this.changedByStaffId,
        separate: this.separate,
        followingOrderIds: [...this.followingOrderIds],
      },
    };
  }

  /** @throws {OrderInvoiceSeparationChangedPayloadError} une charge illisible. */
  static fromPayload(
    payload: Readonly<Record<string, unknown>>,
  ): OrderInvoiceSeparationChangedEvent {
    const text = (key: string): string => {
      const value = payload[key];
      if (typeof value !== "string" || value.length === 0) {
        throw new OrderInvoiceSeparationChangedPayloadError();
      }
      return value;
    };
    const { separate, followingOrderIds } = payload;
    if (typeof separate !== "boolean" || !isTextList(followingOrderIds)) {
      throw new OrderInvoiceSeparationChangedPayloadError();
    }
    return new OrderInvoiceSeparationChangedEvent(
      text("changeId"),
      text("orderId"),
      text("orderNumber"),
      text("placedByUserId"),
      text("changedByStaffId"),
      separate,
      followingOrderIds,
    );
  }
}

function isTextList(raw: unknown): raw is readonly string[] {
  return Array.isArray(raw) && raw.every((item) => typeof item === "string");
}

/** Un fait « facturée à part » illisible : aucun témoin n'est écrit, le message reste visible. */
export class OrderInvoiceSeparationChangedPayloadError extends TechnicalError {
  constructor() {
    super(
      "order_invoice_separation_changed.payload_invalid",
      "Le fait « commande facturée à part » reçu est illisible (commande, auteur ou sens " +
        "manquants) : son témoin n'a pas été écrit au journal. Le message reste dans la boîte " +
        "d'envoi ; corriger l'émetteur puis le rejouer depuis la carte de santé.",
    );
  }
}
