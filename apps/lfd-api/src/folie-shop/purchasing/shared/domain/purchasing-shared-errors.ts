import { BusinessError, DomainError } from "../../../../platform/shared/errors/app-error.js";

/**
 * Les refus communs aux achats de la Folie Shop
 * (`documentation/folie-shop/plan-stock.md`, § 4). Chaque message nomme le cas
 * et le geste de sortie.
 */

export class UnknownCurrencyError extends DomainError {
  constructor(value: string) {
    super(
      "folie_shop.purchasing.currency_unknown",
      `« ${value} » n'est pas une devise connue des achats : écrivez son code ISO 4217 à trois lettres (USD, CNY, EUR, JPY…). Une devise absente de la liste s'y ajoute avec son exposant.`,
    );
  }
}

export class UnknownSkuError extends DomainError {
  constructor(sku: string) {
    super(
      "folie_shop.purchasing.sku_unknown",
      `Le SKU « ${sku} » n'existe pas au catalogue : vérifiez-le sur la fiche du produit.`,
    );
  }
}

export class DiscontinuedSkuError extends BusinessError {
  constructor(sku: string) {
    super(
      "folie_shop.purchasing.sku_discontinued",
      `La déclinaison « ${sku} » est arrêtée : réactivez-la au catalogue avant de la commander.`,
    );
  }
}

/** Il ne se recevrait pas : le stock refuse toute pièce sous ce SKU. */
export class VirtualKitNotOrderableError extends BusinessError {
  constructor(sku: string) {
    super(
      "folie_shop.purchasing.virtual_kit",
      `« ${sku} » est un kit virtuel, monté à la vente : il ne se commande pas à un fournisseur. Commandez ses composants.`,
    );
  }
}

export class InvalidReversalReasonError extends DomainError {
  constructor(max: number) {
    super(
      "folie_shop.purchasing.reversal_reason_invalid",
      `Une contre-passation dit pourquoi : écrivez le motif, en ${String(max)} caractères au plus.`,
    );
  }
}
