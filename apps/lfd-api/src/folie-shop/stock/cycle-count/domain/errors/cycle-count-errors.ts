import { BusinessError, DomainError } from "../../../../../platform/shared/errors/app-error.js";

/** Les refus de l'inventaire tournant (`documentation/folie-shop/plan-stock.md`, § 10.4). */

export class InvalidCountCadenceError extends DomainError {
  constructor(maxMonths: number) {
    super(
      "folie_shop.cycle_count.cadence_invalid",
      `Ces fréquences ne vont pas : des nombres entiers de mois, de 1 à ${String(maxMonths)}, et un article A se compte au moins aussi souvent qu'un B, un B qu'un C.`,
    );
  }
}

export class CycleCountOutsideWarehouseError extends BusinessError {
  constructor(name: string) {
    super(
      "folie_shop.cycle_count.not_a_warehouse",
      `« ${name} » n'est pas un entrepôt en service : l'inventaire tournant se propose par entrepôt. Pour une boutique, ouvrez un inventaire.`,
    );
  }
}

export class NothingToCountError extends BusinessError {
  constructor(warehouse: string) {
    super(
      "folie_shop.cycle_count.nothing_due",
      `Plus rien n'est à compter dans cette liste à « ${warehouse} » : un inventaire ouvert la porte peut-être déjà. Rechargez la liste du jour et les inventaires en cours.`,
    );
  }
}
