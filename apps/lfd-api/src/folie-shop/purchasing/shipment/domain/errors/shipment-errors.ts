import {
  BusinessError,
  DomainError,
  ResourceNotFoundError,
} from "../../../../../platform/shared/errors/app-error.js";

/**
 * Les refus des conteneurs (`documentation/folie-shop/plan-stock.md`, § 4.4).
 * Chaque message nomme le cas et le geste de sortie : il est lu par la
 * personne des achats, sans le code sous les yeux.
 */

export class ShipmentNotFoundError extends ResourceNotFoundError {
  constructor(id: string) {
    super(
      "folie_shop.shipment.not_found",
      `Le conteneur « ${id} » n'existe pas : rechargez la liste des conteneurs.`,
    );
  }
}

export class ShipmentLineNotFoundError extends ResourceNotFoundError {
  constructor(reference: string) {
    super(
      "folie_shop.shipment.line_not_found",
      `Cette ligne n'est pas dans le conteneur ${reference} : rechargez-le.`,
    );
  }
}

export class OrderItemNotFoundError extends ResourceNotFoundError {
  constructor(id: string) {
    super(
      "folie_shop.shipment.order_item_not_found",
      `L'article de commande « ${id} » n'existe pas : choisissez-le dans ce qui reste à expédier.`,
    );
  }
}

export class InvalidShipmentReferenceError extends DomainError {
  constructor(max: number) {
    super(
      "folie_shop.shipment.reference_invalid",
      `Un conteneur porte son numéro, celui du connaissement ou celui du suivi, en ${max} caractères au plus : recopiez-le.`,
    );
  }
}

export class InvalidCarrierError extends DomainError {
  constructor(max: number) {
    super(
      "folie_shop.shipment.carrier_invalid",
      `Le nom du transporteur tient en ${max} caractères : raccourcissez-le, ou laissez-le vide.`,
    );
  }
}

export class ShipmentDestinationNotWarehouseError extends BusinessError {
  constructor(locationId: string) {
    super(
      "folie_shop.shipment.destination_not_warehouse",
      `L'emplacement « ${locationId} » n'est pas un entrepôt en service : un conteneur arrive dans un entrepôt. Choisissez-en un dans la liste des emplacements.`,
    );
  }
}

export class InvalidShipmentDayError extends DomainError {
  constructor(value: string) {
    super(
      "folie_shop.shipment.day_invalid",
      `« ${value} » n'est pas une date : écrivez-la au format AAAA-MM-JJ.`,
    );
  }
}

export class ShipmentDayInFutureError extends DomainError {
  constructor(what: string, day: string) {
    super(
      "folie_shop.shipment.day_in_future",
      `${what} du ${day} n'a pas encore eu lieu : ce geste constate ce qui s'est passé. Attendez ce jour, ou corrigez la date.`,
    );
  }
}

export class ArrivalBeforeDepartureError extends DomainError {
  constructor(arrival: string, departure: string) {
    super(
      "folie_shop.shipment.arrival_before_departure",
      `Une arrivée le ${arrival} précéderait le départ du ${departure} : corrigez l'une des deux dates.`,
    );
  }
}

export class InvalidShippedQuantityError extends DomainError {
  constructor(value: number) {
    super(
      "folie_shop.shipment.quantity_invalid",
      `La quantité « ${value} » ne va pas : écrivez un nombre entier de pièces, au moins 1. Pour n'en mettre aucune, retirez la ligne.`,
    );
  }
}

export class OrderNotShippableError extends BusinessError {
  constructor(reference: string) {
    super(
      "folie_shop.shipment.order_not_placed",
      `La commande ${reference} n'est pas en cours : seule une commande passée, ni annulée ni soldée, part en conteneur.`,
    );
  }
}

export class ShipmentExceedsOrderError extends BusinessError {
  constructor(sku: string, orderReference: string, pieces: number, remaining: number) {
    super(
      "folie_shop.shipment.exceeds_order",
      `${pieces} pièces de « ${sku} » dépassent ce qui reste à expédier de la commande ${orderReference} (${remaining}) : baissez la quantité. Un surplus envoyé par le fournisseur se constate à la réception.`,
    );
  }
}

export class ShipmentEmptyError extends BusinessError {
  constructor(reference: string) {
    super(
      "folie_shop.shipment.empty",
      `Le conteneur ${reference} n'emporte rien : il lui faut au moins une ligne pour partir et tant qu'il est en route. Ajoutez une ligne, ou importez sa liste de colisage.`,
    );
  }
}

export class ShipmentStatusError extends BusinessError {
  constructor(reference: string, status: string, gesture: string) {
    super(
      "folie_shop.shipment.status_refused",
      `Le conteneur ${reference} est ${status} : ${gesture}. Rechargez-le pour voir les gestes possibles.`,
    );
  }
}
