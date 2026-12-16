import {
  BusinessError,
  DomainError,
  ResourceNotFoundError,
} from "../../../../../platform/shared/errors/app-error.js";

/** Les refus d'un retour client (`documentation/folie-shop/plan-stock.md`, § 7.3). */

export class CustomerReturnNotFoundError extends ResourceNotFoundError {
  constructor(id: string) {
    super("folie_shop.stock.customer_return_not_found", `Le retour client « ${id} » n'existe pas.`);
  }
}

/** Rien n'est sorti du stock pour cette ligne : il n'y a pas de valeur à rendre. */
export class OrderLineNotSoldError extends ResourceNotFoundError {
  constructor(orderLineRef: string) {
    super(
      "folie_shop.stock.order_line_not_sold",
      `Aucune pièce n'est partie du stock pour la ligne de commande « ${orderLineRef} » : vérifiez la référence. Une pièce vendue à la caisse d'une boutique ne se rend pas ici : un inventaire la remet au stock.`,
    );
  }
}

export class EmptyCustomerReturnError extends DomainError {
  constructor() {
    super(
      "folie_shop.stock.customer_return_empty",
      "Un retour contrôle au moins une pièce : saisissez-la avec son verdict.",
    );
  }
}

export class DuplicateReturnLineError extends DomainError {
  constructor(sku: string) {
    super(
      "folie_shop.stock.customer_return_duplicate",
      `« ${sku} » figure deux fois avec le même verdict : additionnez ses pièces sur une ligne.`,
    );
  }
}

export class CustomerReturnPlaceError extends BusinessError {
  constructor(name: string) {
    super(
      "folie_shop.stock.customer_return_place",
      `« ${name} » n'est pas un entrepôt : un retour se contrôle à un entrepôt.`,
    );
  }
}
