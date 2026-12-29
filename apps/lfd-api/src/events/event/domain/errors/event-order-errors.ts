import {
  BusinessError,
  DomainError,
  ResourceNotFoundError,
} from "../../../../platform/shared/errors/app-error.js";

export class InvalidEventOrderError extends DomainError {
  constructor(readonly reason: string) {
    super("events.order.invalid", `Commande de l'événement refusée : ${reason}`);
  }
}

/** Une commande se prépare pour quelqu'un : un client enregistré, ou un client sans compte. */
export class EventCustomerMissingError extends BusinessError {
  constructor(readonly eventName: string) {
    super(
      "events.order.customer_missing",
      `L'événement « ${eventName} » n'a pas encore de client : enregistrez un client et son ` +
        "règlement, ou notez un client sans compte, puis ajoutez ses commandes.",
    );
  }
}

/** Une commande se remet un des jours de l'événement. */
export class EventOrderDayOutsideError extends BusinessError {
  constructor(
    readonly day: string,
    readonly start: string,
    readonly end: string,
  ) {
    super(
      "events.order.day_outside",
      `Le ${day} n'est pas un jour de l'événement (du ${start} au ${end}) : choisissez un de ses ` +
        "jours, ou changez d'abord les dates de l'événement.",
    );
  }
}

export class EventOrderNotFoundError extends ResourceNotFoundError {
  constructor(readonly orderId: string) {
    super(
      "events.order.not_found",
      `Aucune commande « ${orderId} » en vigueur sur cet événement : elle a peut-être été retirée, rechargez la page.`,
    );
  }
}

/** Le point n'existe pas, est archivé, ou ne remet pas de commandes. */
export class EventPickupPointNotFoundError extends ResourceNotFoundError {
  constructor(readonly pickupAddressId: string) {
    super(
      "events.order.pickup_point_not_found",
      "Ce point de retrait est introuvable ou ne remet plus de commandes : rechargez la page et " +
        "choisissez-en un autre.",
    );
  }
}

/** Ce qu'une commande de l'atelier encore à faire empêche. */
export type HeldEventGesture = "move_event" | "move_order" | "archive_order" | "archive_event";

const HELD_GESTURES: Readonly<Record<HeldEventGesture, string>> = {
  move_event: "L'événement n'est pas déplacé",
  move_order: "La commande n'a pas changé de jour",
  archive_order: "La commande n'est pas retirée",
  archive_event: "L'événement n'est pas archivé",
};

/** L'atelier préparerait pour un jour, ou pour un événement, qui n'est plus le bon. */
export class EventSupplyOrderOpenError extends BusinessError {
  constructor(
    readonly gesture: HeldEventGesture,
    readonly orderNumbers: readonly string[],
  ) {
    const many = orderNumbers.length > 1;
    super(
      "events.supply.order_open",
      `${HELD_GESTURES[gesture]} : l'atelier prépare encore ${orderNumbers.join(", ")}. ` +
        `Annulez d'abord ${many ? "ces commandes depuis leur fiche" : "cette commande depuis sa fiche"}, ` +
        "puis recommencez.",
    );
  }
}

/** Un fournisseur prépare encore cette commande : la retirer ne le préviendrait pas. */
export class EventOrderPurchaseOrderInForceError extends BusinessError {
  constructor(
    readonly orderName: string,
    readonly purchaseOrders: readonly { readonly number: string; readonly supplierName: string }[],
  ) {
    const named = purchaseOrders
      .map(({ number, supplierName }) => `${number} (${supplierName})`)
      .join(", ");
    super(
      "events.order.purchase_order_in_force",
      `« ${orderName} » a encore un bon de commande en vigueur : ${named}. Annulez-le d'abord et ` +
        "prévenez le fournisseur, puis retirez la commande.",
    );
  }
}
