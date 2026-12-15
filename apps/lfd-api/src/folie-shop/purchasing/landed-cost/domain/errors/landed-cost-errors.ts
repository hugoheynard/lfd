import {
  BusinessError,
  DomainError,
  ResourceNotFoundError,
} from "../../../../../platform/shared/errors/app-error.js";

/** Les refus des frais d'approche (`documentation/folie-shop/plan-stock.md`, § 4.5). */

export class LandedCostNotFoundError extends ResourceNotFoundError {
  constructor(shipmentReference: string) {
    super(
      "folie_shop.landed_cost.not_found",
      `Ce frais n'est pas au conteneur ${shipmentReference} : rechargez ses frais.`,
    );
  }
}

export class InvalidLandedCostAmountError extends DomainError {
  constructor(value: number, max: number) {
    super(
      "folie_shop.landed_cost.amount_invalid",
      `Le montant « ${value} » ne va pas : écrivez ce qui a été payé en centimes d'euro, un nombre entier de 1 à ${max}.`,
    );
  }
}

export class InvalidCostInvoiceReferenceError extends DomainError {
  constructor(max: number) {
    super(
      "folie_shop.landed_cost.invoice_reference_invalid",
      `La référence de la facture tient en ${max} caractères : recopiez son numéro, ou laissez-la vide.`,
    );
  }
}

export class TooManyLandedCostsError extends BusinessError {
  constructor(shipmentReference: string, max: number) {
    super(
      "folie_shop.landed_cost.too_many",
      `Le conteneur ${shipmentReference} a déjà ${max} frais : regroupez les factures de même nature.`,
    );
  }
}

export class LandedCostsClosedError extends BusinessError {
  constructor(shipmentReference: string, status: string) {
    super(
      "folie_shop.landed_cost.closed",
      `Le conteneur ${shipmentReference} est ${status} : ses frais ne changent plus. S'il est réceptionné et qu'une facture arrive après coup, ajoutez-la comme frais tardif.`,
    );
  }
}

export class LateCostBeforeReceiptError extends BusinessError {
  constructor(shipmentReference: string, status: string) {
    super(
      "folie_shop.landed_cost.not_received",
      `Le conteneur ${shipmentReference} est ${status}, pas réceptionné : un frais tardif s'ajoute après sa réception. Avant elle, ajoutez un frais ordinaire.`,
    );
  }
}
