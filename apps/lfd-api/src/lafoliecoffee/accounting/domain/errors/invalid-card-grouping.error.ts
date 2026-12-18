import { DomainError } from "../../../../platform/shared/errors/app-error.js";

/**
 * Un réglage de facture carte qui n'est ni « à chaque commande » ni
 * « regroupée ». À part des autres refus du réglage : la valeur qu'il garde
 * l'importe, eux importent ses libellés.
 */
export class InvalidCardGroupingError extends DomainError {
  constructor(readonly raw: string) {
    super(
      "accounting.card_invoicing.invalid",
      `Réglage de facture des paiements par carte « ${raw} » inconnu : attendu une facture à ` +
        `chaque commande (per_order) ou la facture regroupée par période (per_period).`,
    );
  }
}
