import { DomainError } from "../../../../platform/shared/errors/app-error.js";
import { LISTING_PAGE_MAX } from "../../channels/listing.reader.js";

/** Une page de liste hors des bornes : un défaut de l'appelant, pas une donnée du catalogue. */
export class InvalidListingPageError extends DomainError {
  constructor() {
    super(
      "folie_shop.listing.invalid_page",
      `La page demandée est hors des bornes : le décalage est un entier positif ou nul, la taille un entier de 1 à ${String(LISTING_PAGE_MAX)}. Corrigez la demande.`,
    );
  }
}

/** @throws {InvalidListingPageError} */
export function assertListingPage(page: { readonly offset: number; readonly limit: number }): void {
  const offsetOk = Number.isInteger(page.offset) && page.offset >= 0;
  const limitOk = Number.isInteger(page.limit) && page.limit >= 1 && page.limit <= LISTING_PAGE_MAX;
  if (!offsetOk || !limitOk) {
    throw new InvalidListingPageError();
  }
}

/** Une fourchette de prix impossible : une liste vide en silence cacherait l'erreur de l'appelant. */
export class InvalidListingPriceRangeError extends DomainError {
  constructor() {
    super(
      "folie_shop.listing.invalid_price_range",
      "La fourchette de prix est impossible : chaque borne est un nombre entier de centimes, positif ou nul, et le minimum ne dépasse pas le maximum. Corrigez la demande.",
    );
  }
}

/** @throws {InvalidListingPriceRangeError} */
export function assertListingPriceRange(filters: {
  readonly minPriceCents: number | null;
  readonly maxPriceCents: number | null;
}): void {
  const { minPriceCents: min, maxPriceCents: max } = filters;
  const boundOk = (bound: number | null) =>
    bound === null || (Number.isInteger(bound) && bound >= 0);
  if (!boundOk(min) || !boundOk(max) || (min !== null && max !== null && min > max)) {
    throw new InvalidListingPriceRangeError();
  }
}
