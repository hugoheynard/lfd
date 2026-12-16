import { DomainError } from "../../../../../../platform/shared/errors/app-error.js";

/** Les refus des prévisions (`documentation/folie-shop/plan-stock.md`, § 10.3). */

export class InvalidCoverageError extends DomainError {
  constructor(max: number) {
    super(
      "folie_shop.purchase_coverage.invalid",
      `La couverture voulue est un nombre entier de semaines, de 1 à ${String(max)}.`,
    );
  }
}

export class CoverageCategoryUnknownError extends DomainError {
  constructor(categoryId: string) {
    super(
      "folie_shop.purchase_coverage.category_unknown",
      `La catégorie « ${categoryId} » n'existe pas au catalogue : rechargez la liste des catégories.`,
    );
  }
}
