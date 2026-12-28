import { DomainError } from "../../../../../platform/shared/errors/app-error.js";

/** Le plus long délai qu'on accorde : trente jours avant la séance. */
export const MAX_BUYER_REFUND_HOURS = 720;

/** Un délai de remboursement par l'acheteur qui n'est pas un nombre d'heures admis. */
export class InvalidBuyerRefundHoursError extends DomainError {
  constructor() {
    super(
      "folie_event.event.buyer_refund_hours_invalid",
      `Le délai de remboursement par l'acheteur est un nombre entier d'heures avant la séance, de 0 à ${String(MAX_BUYER_REFUND_HOURS)} ; laissez-le vide pour ne pas le permettre.`,
    );
  }
}

/**
 * **Jusqu'à quand l'acheteur peut demander le remboursement d'un billet
 * payé** (`plan-e5.md`, § 12.2 q3 et § 12.5) : un nombre d'heures avant le
 * début de la séance ; `null` : il ne le peut pas. Le délai se juge à la
 * demande, pas au réglage : le changer ne retire aucune demande déjà faite.
 *
 * @throws {InvalidBuyerRefundHoursError} négatif, non entier, ou au-delà de trente jours.
 */
export function checkedBuyerRefundHours(value: number | null): number | null {
  if (
    value !== null &&
    (!Number.isSafeInteger(value) || value < 0 || value > MAX_BUYER_REFUND_HOURS)
  ) {
    throw new InvalidBuyerRefundHoursError();
  }
  return value;
}
