import {
  BusinessError,
  DomainError,
  ResourceNotFoundError,
} from "../../../../../../platform/shared/errors/app-error.js";

/** Les refus des saisons (`documentation/folie-shop/plan-stock.md`, § 10.3 bis). */

export class SeasonNotFoundError extends ResourceNotFoundError {
  constructor(id: string) {
    super(
      "folie_shop.season.not_found",
      `La saison « ${id} » n'existe pas : rechargez la liste des saisons.`,
    );
  }
}

export class InvalidSeasonCodeError extends DomainError {
  constructor(value: string) {
    super(
      "folie_shop.season.code_invalid",
      `« ${value} » n'est pas un code de saison : de 2 à 12 lettres, chiffres ou tirets, comme PE27.`,
    );
  }
}

export class SeasonCodeTakenError extends BusinessError {
  constructor(code: string) {
    super(
      "folie_shop.season.code_taken",
      `Une saison s'appelle déjà « ${code} », peut-être archivée : reprenez-la, ou choisissez un autre code.`,
    );
  }
}

export class InvalidSeasonDayError extends DomainError {
  constructor(value: string) {
    super(
      "folie_shop.season.day_invalid",
      `« ${value} » n'est pas un jour du calendrier : écrivez-le AAAA-MM-JJ.`,
    );
  }
}

export class SeasonDaysOutOfOrderError extends DomainError {
  constructor() {
    super(
      "folie_shop.season.days_out_of_order",
      "Les dates de la saison ne se suivent pas : chaque période finit après avoir commencé, et les achats commencent et finissent au plus tard avec les ventes.",
    );
  }
}

export class SeasonArchivedError extends BusinessError {
  constructor(code: string) {
    super(
      "folie_shop.season.archived",
      `La saison ${code} est archivée : remettez-la en service avant de la modifier ou d'y rattacher une commande.`,
    );
  }
}

export class SeasonProductUnknownError extends DomainError {
  constructor(productId: string) {
    super(
      "folie_shop.season.product_unknown",
      `Le produit « ${productId} » n'existe pas au catalogue : rechargez la liste des produits.`,
    );
  }
}

export class SeasonProductArchivedError extends BusinessError {
  constructor(product: string) {
    super(
      "folie_shop.season.product_archived",
      `« ${product} » est archivé au catalogue : il n'entre plus dans un assortiment.`,
    );
  }
}

export class SeasonProductNotFoundError extends ResourceNotFoundError {
  constructor(code: string) {
    super(
      "folie_shop.season.product_not_in_season",
      `Ce produit n'est pas dans l'assortiment de ${code} : rechargez la saison.`,
    );
  }
}

export class SeasonTooLargeError extends BusinessError {
  constructor(code: string, max: number) {
    super(
      "folie_shop.season.too_large",
      `L'assortiment de ${code} a déjà ${String(max)} produits, le plus qu'une saison en porte.`,
    );
  }
}

export class InvalidTargetPiecesError extends DomainError {
  constructor(max: number) {
    super(
      "folie_shop.season.target_invalid",
      `La quantité visée est un nombre entier de pièces, de 1 à ${String(max)} ; laissez vide si vous ne la connaissez pas encore.`,
    );
  }
}

export class InvalidReferenceProductsError extends DomainError {
  constructor(max: number) {
    super(
      "folie_shop.season.references_invalid",
      `Les produits de référence sont d'autres produits, chacun une seule fois, ${String(max)} au plus.`,
    );
  }
}
