import {
  BusinessError,
  DomainError,
  ResourceNotFoundError,
  TechnicalError,
} from "../../../../../platform/shared/errors/app-error.js";

/**
 * Les refus des commandes fournisseur (`documentation/folie-shop/plan-stock.md`,
 * § 4.3). Chaque message nomme le cas et le geste de sortie : il est lu par
 * la personne des achats, sans le code sous les yeux.
 */

export class PurchaseOrderNotFoundError extends ResourceNotFoundError {
  constructor(id: string) {
    super(
      "folie_shop.purchase_order.not_found",
      `La commande fournisseur « ${id} » n'existe pas : rechargez la liste des commandes.`,
    );
  }
}

export class PurchaseOrderLineNotFoundError extends ResourceNotFoundError {
  constructor(reference: string, lineId: string) {
    super(
      "folie_shop.purchase_order.line_not_found",
      `La ligne « ${lineId} » n'est pas dans la commande ${reference} : rechargez la commande.`,
    );
  }
}

export class DestinationNotWarehouseError extends BusinessError {
  constructor(locationId: string) {
    super(
      "folie_shop.purchase_order.destination_not_warehouse",
      `L'emplacement « ${locationId} » n'est pas un entrepôt en service : une commande fournisseur arrive dans un entrepôt. Choisissez-en un dans la liste des emplacements.`,
    );
  }
}

export class InvalidEstimatedArrivalError extends DomainError {
  constructor(value: string) {
    super(
      "folie_shop.purchase_order.estimated_arrival_invalid",
      `« ${value} » n'est pas une date : écrivez-la au format AAAA-MM-JJ.`,
    );
  }
}

export class InvalidSupplierOrderReferenceError extends DomainError {
  constructor() {
    super(
      "folie_shop.purchase_order.supplier_reference_invalid",
      "La référence du fournisseur tient en 64 caractères : recopiez-la depuis sa confirmation, ou laissez-la vide.",
    );
  }
}

export class InvalidOrderQuantityError extends DomainError {
  constructor(what: string, value: number, max: number) {
    super(
      "folie_shop.purchase_order.quantity_invalid",
      `${what} « ${value} » ne va pas : écrivez un nombre entier de 1 à ${max}.`,
    );
  }
}

export class InvalidUnitPriceError extends DomainError {
  constructor(value: number, max: number) {
    super(
      "folie_shop.purchase_order.unit_price_invalid",
      `Le prix unitaire « ${value} » ne va pas : écrivez-le en unité mineure de la devise (centimes de dollar, fen de yuan), un nombre entier de 0 à ${max}.`,
    );
  }
}

export class PurchaseOrderTooLongError extends BusinessError {
  constructor(reference: string, max: number) {
    super(
      "folie_shop.purchase_order.too_many_lines",
      `La commande ${reference} a déjà ${max} lignes : commandez le reste dans une autre commande.`,
    );
  }
}

export class PackOfAnotherSupplierError extends BusinessError {
  constructor(packReference: string, reference: string) {
    super(
      "folie_shop.purchase_order.pack_of_another_supplier",
      `Le carton « ${packReference} » est celui d'un autre fournisseur que celui de la commande ${reference} : choisissez un carton de ce fournisseur.`,
    );
  }
}

export class PurchaseOrderNotDraftError extends BusinessError {
  constructor(reference: string) {
    super(
      "folie_shop.purchase_order.not_draft",
      `La commande ${reference} est passée : ses lignes et ses prix sont figés. Une quantité se corrige par la réduction d'une ligne.`,
    );
  }
}

export class PurchaseOrderEndedError extends BusinessError {
  constructor(reference: string, status: "cancelled" | "closed") {
    super(
      "folie_shop.purchase_order.ended",
      `La commande ${reference} est ${status === "cancelled" ? "annulée" : "soldée"} : elle ne change plus. Commencez-en une autre.`,
    );
  }
}

export class PurchaseOrderNotPlacedError extends BusinessError {
  constructor(reference: string, because: string) {
    super(
      "folie_shop.purchase_order.not_placed",
      `La commande ${reference} est un brouillon : ${because}. Passez-la, ou abandonnez-la.`,
    );
  }
}

export class PurchaseOrderInShipmentError extends BusinessError {
  constructor(reference: string, shipments: readonly string[]) {
    super(
      "folie_shop.purchase_order.in_shipment",
      `La commande ${reference} ne s'annule plus : ${shipments.join(", ")} en emporte des pièces. Retirez ses lignes du conteneur, ou soldez la commande si le reste ne viendra pas.`,
    );
  }
}

export class SkuNotInLineError extends DomainError {
  constructor(sku: string) {
    super(
      "folie_shop.purchase_order.sku_not_in_line",
      `Le SKU « ${sku} » n'est pas dans cette ligne : rechargez la commande et choisissez un article de la ligne.`,
    );
  }
}

export class InvalidReducedQuantityError extends DomainError {
  constructor(value: number) {
    super(
      "folie_shop.purchase_order.reduced_quantity_invalid",
      `La quantité « ${value} » ne va pas : écrivez le nombre entier de pièces que le fournisseur livrera, zéro s'il n'en livrera aucune.`,
    );
  }
}

export class OrderLineNotReducedError extends BusinessError {
  constructor(sku: string, pieces: number) {
    super(
      "folie_shop.purchase_order.line_not_reduced",
      `La ligne de « ${sku} » compte ${pieces} pièces : la commande est passée, sa quantité ne peut que baisser. Commandez le supplément dans une autre commande.`,
    );
  }
}

export class OrderLineBelowShippedError extends BusinessError {
  constructor(sku: string, pieces: number, shipped: number) {
    super(
      "folie_shop.purchase_order.line_below_shipped",
      `${shipped} pièces de « ${sku} » sont déjà en conteneur : la ligne ne descend pas à ${pieces}. Corrigez d'abord le conteneur, ou réduisez à ${shipped} au plus bas.`,
    );
  }
}

export class PurchaseOrderEmptyError extends BusinessError {
  constructor(reference: string) {
    super(
      "folie_shop.purchase_order.empty",
      `La commande ${reference} n'a aucune ligne : ajoutez au moins une ligne avant de la passer.`,
    );
  }
}

export class PurchaseOrderUnpricedError extends BusinessError {
  constructor(reference: string, lines: number) {
    super(
      "folie_shop.purchase_order.unpriced",
      `La commande ${reference} a ${lines} ligne(s) sans prix : posez le prix de chaque ligne (droit « valeur du stock ») avant de la passer.`,
    );
  }
}

export class PurchaseOrderChangedError extends BusinessError {
  constructor() {
    super(
      "folie_shop.purchase_order.changed",
      "Cette commande vient d'être modifiée par quelqu'un d'autre : rechargez-la, puis refaites votre geste.",
    );
  }
}

export class PurchaseOrderNumberingError extends TechnicalError {
  constructor(year: number) {
    super(
      "folie_shop.purchase_order.numbering_failed",
      `Le compteur des commandes fournisseur de ${year} n'a rendu aucun numéro : réessayez, et signalez-le si cela recommence.`,
    );
  }
}
