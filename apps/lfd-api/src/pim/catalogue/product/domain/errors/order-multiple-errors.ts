import { BusinessError, DomainError } from "../../../../../platform/shared/errors/app-error.js";

function audienceLabel(audience: string): string {
  return audience === "pro" ? "professionnels" : "particuliers";
}

/**
 * Un multiple qui ne dit rien de vendable : zéro, un, un nombre à virgule
 * (`documentation/catalogue/plan-multiple-de-commande.md`, Q2).
 */
export class InvalidOrderMultipleError extends DomainError {
  constructor(audience: string, multiple: number) {
    super(
      "catalogue.variant.invalid_order_multiple",
      `Multiple de commande impossible (${audienceLabel(audience)}) : ` +
        `${String(multiple)} n'est pas un nombre entier de pièces d'au moins 2. ` +
        `Saisissez 2 ou plus, ou laissez la case vide pour ne poser aucun multiple.`,
    );
  }
}

/**
 * Un minimum que le multiple ne permet jamais d'atteindre exactement (Q3) :
 * avec un multiple de 12, on commande 12 ou 24, jamais 15.
 */
export class MinQuantityOffOrderMultipleError extends DomainError {
  constructor(sku: string, audience: string, minimum: number, multiple: number) {
    super(
      "catalogue.variant.min_quantity_off_order_multiple",
      `La déclinaison « ${sku} » se commande par ${String(multiple)} (${audienceLabel(audience)}) : ` +
        `son minimum de ${String(minimum)} n'en est pas un multiple. ` +
        `Posez un minimum multiple de ${String(multiple)}, ou laissez-le vide : ` +
        `le multiple vaut alors minimum.`,
    );
  }
}

/**
 * Un multiple en pièces sur une déclinaison vendue au poids : elle a déjà son
 * pas, en grammes (`weightStepGrams`), et personne ne lirait celui-ci.
 */
export class OrderMultipleOnWeightSaleError extends BusinessError {
  constructor(sku: string) {
    super(
      "catalogue.variant.order_multiple_on_weight_sale",
      `La déclinaison « ${sku} » se vend au poids : son pas se règle en grammes, ` +
        `dans « Tarif & TVA » (pas au poids). Laissez les multiples en pièces vides.`,
    );
  }
}
