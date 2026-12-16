import {
  BusinessError,
  DomainError,
  TechnicalError,
} from "../../../../../platform/shared/errors/app-error.js";

/** Les refus de la précommande (`documentation/folie-shop/plan-stock.md`, § 7.2). */

export class InvalidPreorderCapError extends DomainError {
  constructor(sku: string) {
    super(
      "folie_shop.stock.preorder_cap_invalid",
      `Le contingent de « ${sku} » est un nombre entier de pièces, d'au moins 1. Pour ne plus rien vendre d'avance, fermez la précommande.`,
    );
  }
}

export class PreorderPlaceError extends BusinessError {
  constructor(name: string) {
    super(
      "folie_shop.stock.preorder_not_online",
      `« ${name} » n'est pas un emplacement en ligne en service : une précommande s'ouvre sur le stock du web.`,
    );
  }
}

export class PreorderSkuUnavailableError extends BusinessError {
  constructor(sku: string) {
    super(
      "folie_shop.stock.preorder_sku_unavailable",
      `« ${sku} » est arrêté, ou le catalogue ne le connaît pas : il ne s'ouvre pas en précommande. Vérifiez la fiche du produit.`,
    );
  }
}

/** On ne promet pas plus que ce qui arrive. */
export class PreorderCapExceedsIncomingError extends BusinessError {
  constructor(sku: string, warehouse: string, asked: number, incoming: number, others: number) {
    const elsewhere =
      others === 0 ? "" : `, dont ${String(others)} déjà promises par un autre contingent`;
    super(
      "folie_shop.stock.preorder_cap_exceeds_incoming",
      `${String(asked)} « ${sku} » en précommande, et ${String(incoming)} sont à venir à « ${warehouse} »${elsewhere}. Baissez le contingent, ou passez d'abord une commande au fournisseur.`,
    );
  }
}

/** Des clients comptent dessus. */
export class PreorderCapBelowReservedError extends BusinessError {
  constructor(sku: string, reserved: number) {
    super(
      "folie_shop.stock.preorder_cap_below_reserved",
      `${String(reserved)} « ${sku} » sont déjà précommandés : le contingent ne descend pas en dessous. Fermez la précommande pour ne plus en vendre, sans toucher à ceux-là.`,
    );
  }
}

/** Le contingent n'est pas ouvert, ou il n'en reste pas assez. */
export class PreorderUnavailableError extends BusinessError {
  constructor(sku: string, left: number) {
    super(
      "folie_shop.stock.preorder_unavailable",
      left === 0
        ? `« ${sku} » ne se précommande pas, ou plus : son contingent est épuisé ou fermé.`
        : `Il ne reste que ${String(left)} « ${sku} » à précommander. Réduisez la quantité.`,
    );
  }
}

export class PreorderEndedError extends BusinessError {
  constructor(orderLineRef: string) {
    super(
      "folie_shop.stock.preorder_ended",
      `La précommande de la ligne « ${orderLineRef} » est déjà servie, relâchée ou échue : elle ne change plus.`,
    );
  }
}

/** Sous les verrous de la réception, les pièces qui viennent d'entrer sont libres : sinon, rien ne se valide. */
export class PreorderServiceLostError extends TechnicalError {
  constructor(sku: string) {
    super(
      "folie_shop.stock.preorder_service_lost",
      `Les pièces de « ${sku} » qui viennent d'entrer n'ont pas pu servir les précommandes : la réception n'est pas validée. Réessayez, et signalez-le si cela recommence.`,
    );
  }
}
