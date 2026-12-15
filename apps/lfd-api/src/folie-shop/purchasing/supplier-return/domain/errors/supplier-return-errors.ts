import {
  BusinessError,
  DomainError,
  ResourceNotFoundError,
} from "../../../../../platform/shared/errors/app-error.js";

/**
 * Les refus des retours au fournisseur (`documentation/folie-shop/plan-stock.md`,
 * § 4.8). Chaque message nomme le cas et le geste de sortie.
 */

export class SupplierReturnNotFoundError extends ResourceNotFoundError {
  constructor(id: string) {
    super(
      "folie_shop.supplier_return.not_found",
      `Le retour fournisseur « ${id} » n'existe pas : rechargez la liste des retours.`,
    );
  }
}

export class ReturnLineNotFoundError extends ResourceNotFoundError {
  constructor(reference: string, sku: string) {
    super(
      "folie_shop.supplier_return.line_not_found",
      `« ${sku} » n'est pas à cette adresse sur le retour ${reference} : rechargez-le.`,
    );
  }
}

export class InvalidReturnedSkuError extends DomainError {
  constructor() {
    super(
      "folie_shop.supplier_return.sku_invalid",
      "Cette ligne ne dit pas quel article repart : donnez son SKU, sans espace.",
    );
  }
}

export class InvalidReturnedPiecesError extends DomainError {
  constructor(value: number, max: number) {
    super(
      "folie_shop.supplier_return.pieces_invalid",
      `La quantité « ${String(value)} » ne va pas : écrivez un nombre entier de pièces de 1 à ${String(max)}, ou retirez la ligne.`,
    );
  }
}

export class InvalidRefusalReasonError extends DomainError {
  constructor(max: number) {
    super(
      "folie_shop.supplier_return.refusal_reason_invalid",
      `Dites pourquoi le fournisseur refuse, en ${String(max)} caractères au plus.`,
    );
  }
}

export class InvalidCreditNumberError extends DomainError {
  constructor(max: number) {
    super(
      "folie_shop.supplier_credit.number_invalid",
      `Un avoir a un numéro : recopiez celui du fournisseur, ${String(max)} caractères au plus.`,
    );
  }
}

export class InvalidCreditDayError extends DomainError {
  constructor(value: string) {
    super(
      "folie_shop.supplier_credit.day_invalid",
      `« ${value} » n'est pas la date d'un avoir reçu : écrivez le jour qu'il porte, AAAA-MM-JJ, sans jour à venir.`,
    );
  }
}

export class InvalidCreditAmountError extends DomainError {
  constructor(value: number, max: number) {
    super(
      "folie_shop.supplier_credit.amount_invalid",
      `Le montant « ${String(value)} » ne va pas : écrivez l'avoir dans l'unité mineure de sa devise (des centimes pour le dollar), un nombre entier de 1 à ${String(max)}. Si le fournisseur ne rend rien, constatez son refus.`,
    );
  }
}

export class CreditRateMissingError extends DomainError {
  constructor(currencyCode: string) {
    super(
      "folie_shop.supplier_credit.rate_missing",
      `L'avoir est en ${currencyCode} : donnez son taux, combien de ${currencyCode} valent un euro (ex. 1,0832).`,
    );
  }
}

export class CreditRateOnEuroError extends DomainError {
  constructor() {
    super(
      "folie_shop.supplier_credit.rate_on_euro",
      "L'avoir est en euros : il n'a pas de taux de change. Retirez-le, ou corrigez la devise.",
    );
  }
}

export class CreditNumberTakenError extends BusinessError {
  constructor(number: string) {
    super(
      "folie_shop.supplier_credit.number_taken",
      `L'avoir « ${number} » de ce fournisseur a déjà soldé un retour : vérifiez le numéro.`,
    );
  }
}

/** @param status l'état du retour, en mots. */
export class SupplierReturnStateError extends BusinessError {
  constructor(reference: string, status: string, expected: "draft" | "shipped") {
    super(
      "folie_shop.supplier_return.state",
      expected === "draft"
        ? `Le retour ${reference} est ${status} : il ne change plus et ne part plus. Commencez un autre retour.`
        : `Le retour ${reference} est ${status} : seul un retour expédié, et pas encore soldé, se solde.`,
    );
  }
}

export class SupplierReturnEmptyError extends BusinessError {
  constructor(reference: string) {
    super(
      "folie_shop.supplier_return.empty",
      `Le retour ${reference} n'a aucune ligne : dites ce qui repart, et d'où, avant de l'expédier.`,
    );
  }
}

export class SupplierReturnTooLongError extends BusinessError {
  constructor(reference: string, max: number) {
    super(
      "folie_shop.supplier_return.too_long",
      `Le retour ${reference} a déjà ${String(max)} lignes : mettez le reste sur un autre retour.`,
    );
  }
}

export class ReturnedOrderNotFoundError extends ResourceNotFoundError {
  constructor(orderId: string) {
    super(
      "folie_shop.supplier_return.order_not_found",
      `La commande « ${orderId} » n'existe pas : choisissez-en une autre, ou laissez l'origine vide.`,
    );
  }
}

/** La commande d'origine ne peut pas être celle de ces pièces. */
export class ReturnedOrderMismatchError extends BusinessError {
  constructor(orderReference: string, why: "supplier" | "not_placed") {
    super(
      "folie_shop.supplier_return.order_mismatch",
      why === "supplier"
        ? `La commande ${orderReference} est d'un autre fournisseur que ce retour : choisissez une commande du même fournisseur, ou laissez l'origine vide.`
        : `La commande ${orderReference} n'a jamais été passée : rien n'en est arrivé. Choisissez-en une autre, ou laissez l'origine vide.`,
    );
  }
}
