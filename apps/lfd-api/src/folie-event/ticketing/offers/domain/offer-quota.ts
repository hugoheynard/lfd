import { OfferQuotaReachedError } from "./offer-errors.js";

/**
 * Le quota d'offerts tient-il ? `held` : les billets offerts encore valides de
 * l'événement, comptés sous le verrou des offres ; un billet offert puis
 * annulé n'y compte plus.
 *
 * @throws {OfferQuotaReachedError} offrir `requested` billets le dépasserait.
 */
export function assertWithinOfferQuota(
  quota: number | null,
  held: number,
  requested: number,
): void {
  if (quota !== null && held + requested > quota) {
    throw new OfferQuotaReachedError(quota, held, requested);
  }
}
