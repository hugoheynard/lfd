import {
  BusinessError,
  DomainError,
  ResourceNotFoundError,
} from "../../../../../platform/shared/errors/app-error.js";
import { namedList } from "../../../shared/domain/named-list.js";

/**
 * Les refus des ventes de boutique saisies
 * (`documentation/folie-shop/plan-stock.md`, § 8). Une vente a déjà eu lieu :
 * on ne refuse que ce qui ne peut pas être vrai.
 */

export class ShopSalesNotFoundError extends ResourceNotFoundError {
  constructor(id: string) {
    super(
      "folie_shop.shop_sales.not_found",
      `Le lot de ventes « ${id} » n'existe pas : rechargez la liste.`,
    );
  }
}

export class NotAShopError extends BusinessError {
  constructor(name: string) {
    super(
      "folie_shop.shop_sales.not_a_shop",
      `« ${name} » n'est pas une boutique : les ventes de comptoir se saisissent sur la boutique qui a encaissé.`,
    );
  }
}

export class InvalidSalesDayError extends DomainError {
  constructor(value: string) {
    super(
      "folie_shop.shop_sales.day_invalid",
      `« ${value} » n'est pas un jour : écrivez le jour des ventes au format AAAA-MM-JJ.`,
    );
  }
}

export class FutureSalesDayError extends DomainError {
  constructor(day: string) {
    super(
      "folie_shop.shop_sales.day_future",
      `Le ${day} n'est pas encore arrivé : on saisit les ventes d'un jour passé, ou d'aujourd'hui.`,
    );
  }
}

export class EmptyShopSalesError extends DomainError {
  constructor() {
    super(
      "folie_shop.shop_sales.empty",
      "Ce lot n'a aucune vente : saisissez au moins un article et sa quantité.",
    );
  }
}

export class DuplicateSoldSkuError extends DomainError {
  constructor(sku: string) {
    super(
      "folie_shop.shop_sales.sku_twice",
      `« ${sku} » est deux fois dans ce lot : gardez une seule ligne, avec la quantité totale du jour.`,
    );
  }
}

export class UnknownSoldSkuError extends DomainError {
  constructor(skus: readonly string[]) {
    super(
      "folie_shop.shop_sales.sku_unknown",
      `Le catalogue ne connaît pas ${namedList(skus)} : vérifiez le SKU sur le ticket ou l'étiquette. Rien du lot n'a été enregistré.`,
    );
  }
}

export class ShopSalesAlreadyRecordedError extends BusinessError {
  constructor(shop: string, day: string) {
    super(
      "folie_shop.shop_sales.already_recorded",
      `Les ventes de « ${shop} » du ${day} sont déjà saisies. Si celles-ci s'y ajoutent, enregistrez-les comme un complément.`,
    );
  }
}
