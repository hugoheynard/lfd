import { BusinessError, DomainError } from "../../../../../platform/shared/errors/app-error.js";

/** Les refus de la vente en ligne au stock (`documentation/folie-shop/plan-stock.md`, § 5.4, § 7). */

export class DuplicateOrderLineError extends DomainError {
  constructor(orderLineRef: string) {
    super(
      "folie_shop.stock.order_line_duplicate",
      `La ligne de commande « ${orderLineRef} » est demandée deux fois : une ligne a un article et une source.`,
    );
  }
}

/** La réserver encore lui donnerait deux fois ses pièces. */
export class OrderLineAlreadyPromisedError extends BusinessError {
  constructor(orderLineRef: string, promise: "reserved" | "preordered" | "sold") {
    const state = {
      reserved: "a déjà une réservation : relâchez-la avant d'en poser une autre",
      preordered: "est déjà précommandée : relâchez-la avant d'en poser une autre",
      sold: "est déjà partie : elle ne se réserve plus",
    }[promise];
    super(
      "folie_shop.stock.order_line_promised",
      `La ligne de commande « ${orderLineRef} » ${state}.`,
    );
  }
}

export class OrderLineStillPreorderedError extends BusinessError {
  constructor(orderLineRef: string, waiting: number) {
    super(
      "folie_shop.stock.order_line_preordered",
      `La ligne de commande « ${orderLineRef} » attend encore ${String(waiting)} pièces précommandées : elle part quand une réception les aura servies, ou relâchez-la.`,
    );
  }
}

/** Les pièces rendues viennent d'une ligne vendue, et de ses articles. */
export class NotSoldWithOrderLineError extends BusinessError {
  constructor(orderLineRef: string, sku: string) {
    super(
      "folie_shop.stock.return_not_sold",
      `« ${sku} » n'est pas parti avec la ligne de commande « ${orderLineRef} » : vérifiez l'étiquette de la pièce. Si ce colis mélange deux commandes, saisissez un retour par ligne.`,
    );
  }
}

export class MoreReturnedThanSoldError extends BusinessError {
  constructor(orderLineRef: string, sku: string, left: number, asked: number) {
    super(
      "folie_shop.stock.return_exceeds_sale",
      `${String(asked)} « ${sku} » reviendraient de la ligne de commande « ${orderLineRef} », et il n'en reste que ${String(left)} à rendre. Recomptez, et relisez les retours déjà saisis pour cette ligne.`,
    );
  }
}
