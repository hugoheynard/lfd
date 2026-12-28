import {
  BusinessError,
  ResourceNotFoundError,
  TechnicalError,
} from "../../../../platform/shared/errors/app-error.js";

/** Un bon ne part pas sur des lignes que personne n'a relues. */
export class PurchaseOrderOutdatedError extends BusinessError {
  constructor(readonly orderName: string) {
    super(
      "events.purchase_order.outdated",
      `Bon non émis : les lignes de « ${orderName} » ont été modifiées entre-temps. Rechargez la ` +
        "page, relisez-les, puis émettez le bon.",
    );
  }
}

export class PurchaseOrderWithoutLinesError extends BusinessError {
  constructor(
    readonly supplierName: string,
    readonly orderName: string,
  ) {
    super(
      "events.purchase_order.no_line",
      `Bon non émis : aucune ligne de « ${orderName} » n'est confiée à « ${supplierName} ». ` +
        "Choisissez ce fournisseur sur les lignes qu'il prépare, puis émettez le bon.",
    );
  }
}

export class PurchaseOrderIncompleteLinesError extends BusinessError {
  constructor(
    readonly supplierName: string,
    readonly labels: readonly string[],
  ) {
    const named = labels.map((label) => `« ${label} »`).join(", ");
    super(
      "events.purchase_order.incomplete_lines",
      `Bon non émis : il reste à compléter pour « ${supplierName} » : ${named}. Complétez ces ` +
        "lignes et décochez « À compléter », puis émettez le bon.",
    );
  }
}

export class PurchaseOrderTimeMissingError extends BusinessError {
  constructor(readonly orderName: string) {
    super(
      "events.purchase_order.time_missing",
      `Bon non émis : « ${orderName} » n'a pas d'heure de remise. Indiquez-la sur la commande, ` +
        "puis émettez le bon.",
    );
  }
}

/** Un bon dit au fournisseur qui lui commande. */
export class PurchaseOrderOrganizerMissingError extends BusinessError {
  constructor(readonly eventName: string) {
    super(
      "events.purchase_order.organizer_missing",
      `Bon non émis : personne n'organise « ${eventName} ». Choisissez l'organisateur à l'étape 1 ` +
        "« Événement », puis émettez le bon.",
    );
  }
}

/** L'adresse est partie avec la personne : le fournisseur ne saurait pas où livrer. */
export class PurchaseOrderAddressErasedError extends BusinessError {
  constructor(readonly orderName: string) {
    super(
      "events.purchase_order.address_erased",
      `Bon non émis : l'adresse de livraison de « ${orderName} » a été effacée avec le client. ` +
        "Modifiez la commande pour la ressaisir, puis émettez le bon.",
    );
  }
}

export class PurchaseOrderUnchangedError extends BusinessError {
  constructor(
    readonly number: string,
    readonly version: number,
  ) {
    super(
      "events.purchase_order.unchanged",
      `Rien n'a changé depuis le bon ${number}, version ${String(version)} : il est toujours en ` +
        "vigueur, aucune version de plus n'est émise.",
    );
  }
}

export class PurchaseOrderReplacedError extends BusinessError {
  constructor(
    readonly number: string,
    readonly version: number,
    readonly latestVersion: number,
  ) {
    super(
      "events.purchase_order.replaced",
      `La version ${String(version)} du bon ${number} a déjà été remplacée : rechargez la page, et ` +
        `annulez la version ${String(latestVersion)} si elle est encore en vigueur.`,
    );
  }
}

export class PurchaseOrderNotFoundError extends ResourceNotFoundError {
  constructor(readonly purchaseOrderId: string) {
    super(
      "events.purchase_order.not_found",
      `Aucun bon de commande « ${purchaseOrderId} » sur cet événement : rechargez la page.`,
    );
  }
}

/** Le compteur n'a rendu aucune ligne : impossible sur un `INSERT … RETURNING`. */
export class PurchaseOrderCounterSilentError extends TechnicalError {
  constructor() {
    super(
      "events.purchase_order.counter_silent",
      "Le compteur des bons de commande n'a rendu aucun numéro : le bon n'est pas émis. Prévenez l'équipe technique.",
    );
  }
}
