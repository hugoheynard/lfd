import { BusinessError } from "../../../../platform/shared/errors/app-error.js";

export class SupplyNotWorkshopError extends BusinessError {
  constructor(
    readonly number: string,
    readonly supplierName: string,
  ) {
    super(
      "events.supply.not_workshop",
      `Le bon ${number} est pour « ${supplierName} », pas pour notre atelier : il ne se commande ` +
        "pas dans l'application. Téléchargez-le et transmettez-le à cette entité.",
    );
  }
}

export class SupplyPurchaseOrderClosedError extends BusinessError {
  constructor(
    readonly number: string,
    readonly version: number,
    readonly status: "replaced" | "cancelled",
  ) {
    super(
      "events.supply.purchase_order_closed",
      status === "replaced"
        ? `Le bon ${number}, version ${String(version)}, a été remplacé par une version plus ` +
            "récente : rechargez l'événement et commandez depuis le bon en vigueur."
        : `Le bon ${number}, version ${String(version)}, est annulé : émettez-en un nouveau ` +
            "depuis l'événement, puis commandez.",
    );
  }
}

/**
 * Son devis se facture dans l'application : une commande facturée ailleurs ne doit
 * pas s'y ajouter.
 */
export class SupplyRegisteredCustomerError extends BusinessError {
  constructor(readonly eventName: string) {
    super(
      "events.supply.registered_customer",
      `« ${eventName} » a un client enregistré : son devis se facture dans l'application, et une ` +
        "commande facturée hors de l'application ferait double. Passez-la par « Commande pro », " +
        "ou notez un client sans compte à l'étape 2 s'il est facturé ailleurs.",
    );
  }
}

export class SupplyCustomerMissingError extends BusinessError {
  constructor(readonly eventName: string) {
    super(
      "events.supply.customer_missing",
      `« ${eventName} » n'a plus de client : notez un client sans compte à l'étape 2, puis ` +
        "commandez depuis le bon.",
    );
  }
}

export class SupplyOtherDayError extends BusinessError {
  constructor(
    readonly number: string,
    readonly expectedDay: string,
    readonly askedDay: string,
  ) {
    super(
      "events.supply.other_day",
      `Le bon ${number} est pour le ${expectedDay}, pas pour le ${askedDay} : remettez la commande ` +
        "à ce jour, ou changez le jour dans l'événement et émettez une nouvelle version du bon.",
    );
  }
}

/** Le bon dit encore l'ancien jour : l'atelier préparerait pour le mauvais. */
export class SupplyEventMovedError extends BusinessError {
  constructor(
    readonly number: string,
    readonly purchaseOrderDay: string,
    readonly eventDay: string,
  ) {
    super(
      "events.supply.event_moved",
      `Le bon ${number} est pour le ${purchaseOrderDay}, et l'événement prévoit maintenant cette ` +
        `remise le ${eventDay} : émettez une nouvelle version du bon, puis commandez.`,
    );
  }
}

/** Ce qui se prépare déjà ; `null` : un geste simultané vient de passer. */
export interface TakenSupply {
  readonly orderNumber: string;
  readonly isDone: boolean;
}

/** Une commande par fournisseur : une version de plus du bon ne fait pas produire deux fois. */
export class SupplyAlreadyOrderedError extends BusinessError {
  constructor(readonly taken: TakenSupply | null) {
    super("events.supply.already_ordered", alreadyOrderedMessage(taken));
  }
}

function alreadyOrderedMessage(taken: TakenSupply | null): string {
  if (taken === null) {
    return (
      "Cette part de l'événement est déjà commandée à l'atelier : rechargez l'événement pour voir " +
      "la commande, et modifiez-la si besoin."
    );
  }
  return taken.isDone
    ? `La commande ${taken.orderNumber} est déjà passée pour cette part de l'événement, et remise. ` +
        "Pour un supplément, ajoutez une commande à l'événement et émettez son bon."
    : `La commande ${taken.orderNumber} est déjà passée à l'atelier pour cette part de ` +
        "l'événement : modifiez-la, ou annulez-la avant d'en passer une autre.";
}
