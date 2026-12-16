import { DomainError } from "../../../../../../platform/shared/errors/app-error.js";

/** Les refus d'une courbe de tailles (`documentation/folie-shop/plan-stock.md`, § 10.3 bis). */

export class InvalidSizeCurveError extends DomainError {
  constructor(maxSizes: number, maxWeight: number) {
    super(
      "folie_shop.size_curve.invalid",
      `Une courbe de tailles donne à chaque taille, une seule fois, une part entière de 1 à ${String(maxWeight)}, pour ${String(maxSizes)} tailles au plus. Une taille qu'on n'achète pas ne s'écrit pas.`,
    );
  }
}

export class CurveCategoryUnknownError extends DomainError {
  constructor(categoryId: string) {
    super(
      "folie_shop.size_curve.category_unknown",
      `La catégorie « ${categoryId} » n'existe pas au catalogue : rechargez la liste des catégories.`,
    );
  }
}
