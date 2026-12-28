import { OfferQuotaReachedError, StaffOfferQuotaReachedError } from "./offer-errors.js";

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

/**
 * La part de cette personne tient-elle ? Comptée comme le quota de
 * l'événement, sur ses seules offres, celles de ses liens d'invitation comprises.
 *
 * @throws {StaffOfferQuotaReachedError} offrir `requested` billets la dépasserait.
 */
export function assertWithinStaffQuota(
  quota: number | null,
  held: number,
  requested: number,
): void {
  if (quota !== null && held + requested > quota) {
    throw new StaffOfferQuotaReachedError(quota, held, requested);
  }
}
