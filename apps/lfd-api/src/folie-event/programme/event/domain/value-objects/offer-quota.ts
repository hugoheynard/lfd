import { DomainError } from "../../../../../platform/shared/errors/app-error.js";

/** Un quota d'offerts qui n'est pas un nombre entier positif de billets. */
export class InvalidOfferQuotaError extends DomainError {
  constructor() {
    super(
      "folie_event.event.offer_quota_invalid",
      "Le quota de billets offerts est un nombre entier d'au moins 1 ; laissez-le vide pour ne pas en fixer.",
    );
  }
}

/**
 * **Le nombre de billets que l'équipe peut offrir** pour un événement
 * (`plan-e2.md`, § 5.5) : facultatif, positif. Offrir au-delà se refuse à la
 * billetterie, qui le lit par `OpenSessions`.
 *
 * Il ne se compare pas aux billets déjà offerts : le baisser sous eux ne retire
 * aucun billet, il arrête seulement d'en offrir d'autres.
 *
 * @throws {InvalidOfferQuotaError} zéro, négatif ou non entier.
 */
export function checkedOfferQuota(value: number | null): number | null {
  if (value !== null && (!Number.isSafeInteger(value) || value < 1)) {
    throw new InvalidOfferQuotaError();
  }
  return value;
}

/** Les deux limites d'offerts : pour l'événement entier, et par personne de l'équipe. */
export interface OfferQuotaInput {
  readonly offerQuota: number | null;
  /** Absent : la limite par personne garde sa valeur. */
  readonly offerQuotaPerStaff?: number | null | undefined;
}
