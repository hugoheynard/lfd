import { BusinessError, DomainError } from "../../../../../platform/shared/errors/app-error.js";
import { namedList } from "../../../shared/domain/named-list.js";

/** Les refus du réassort (`documentation/folie-shop/plan-stock.md`, § 10.1). */

export class InvalidReplenishmentLevelsError extends DomainError {
  constructor(sku: string) {
    super(
      "folie_shop.stock_replenishment.levels_invalid",
      `Les seuils de « ${sku} » ne vont pas : le minimum et la cible sont des nombres entiers de pièces, et le minimum ne dépasse pas la cible.`,
    );
  }
}

export class NotAPointOfSaleError extends BusinessError {
  constructor(name: string) {
    super(
      "folie_shop.stock_replenishment.not_a_point_of_sale",
      `« ${name} » n'est ni une boutique ni la boutique en ligne : les seuils se posent là où l'on vend.`,
    );
  }
}

export class UnknownReplenishmentSkuError extends DomainError {
  constructor(skus: readonly string[]) {
    super(
      "folie_shop.stock_replenishment.sku_unknown",
      `Le catalogue ne connaît pas ${namedList(skus)} : vérifiez le SKU sur la fiche du produit. Aucun seuil n'est posé.`,
    );
  }
}

export class DuplicateReplenishmentSkuError extends DomainError {
  constructor(sku: string) {
    super(
      "folie_shop.stock_replenishment.sku_twice",
      `« ${sku} » a deux seuils dans la même demande : gardez-en un.`,
    );
  }
}

export class ProductWithoutVariantsError extends BusinessError {
  constructor() {
    super(
      "folie_shop.stock_replenishment.product_without_variants",
      "Ce produit n'a aucune déclinaison active : ajoutez-en une au catalogue, ou rechargez la page.",
    );
  }
}

export class NothingToReplenishError extends BusinessError {
  constructor(origin: string, destination: string) {
    super(
      "folie_shop.stock_replenishment.nothing_to_send",
      `Plus rien n'est proposé de « ${origin} » vers « ${destination} » : un brouillon l'a peut-être déjà pris. Rechargez les propositions et la liste des transferts.`,
    );
  }
}
