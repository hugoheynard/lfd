import { BusinessError, DomainError } from "../../../../../platform/shared/errors/app-error.js";

/** Les refus d'un doute sur un solde (`documentation/folie-shop/plan-stock.md`, § 10.4). */

export class DoubtOutsideWarehouseError extends BusinessError {
  constructor(name: string) {
    super(
      "folie_shop.stock_doubt.not_a_warehouse",
      `« ${name} » n'est pas un entrepôt : une étagère vide ne s'y signale pas. Ouvrez un inventaire de cet article.`,
    );
  }
}

export class UnknownDoubtSkuError extends DomainError {
  constructor(sku: string) {
    super(
      "folie_shop.stock_doubt.sku_unknown",
      `Ni le catalogue ni cet entrepôt ne connaissent « ${sku} » : vérifiez le SKU sur l'étiquette.`,
    );
  }
}

export class DoubtSettledError extends BusinessError {
  constructor(sku: string) {
    super(
      "folie_shop.stock_doubt.settled",
      `Le doute sur « ${sku} » est déjà levé par un inventaire : signalez de nouveau l'étagère si elle est vide.`,
    );
  }
}
