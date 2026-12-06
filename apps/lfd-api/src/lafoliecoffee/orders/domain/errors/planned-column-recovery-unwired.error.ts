import { TechnicalError } from "../../../../platform/shared/errors/app-error.js";

/**
 * Une saisie nomme une commande planifiée, et la passation n'a pas reçu de
 * quoi la solder : refusée plutôt que passée en laissant la colonne manquée.
 */
export class PlannedColumnRecoveryUnwiredError extends TechnicalError {
  constructor() {
    super(
      "orders.planned_column.recovery_unwired",
      "La reprise de la commande planifiée n'est pas branchée : la commande n'a pas été passée. Prévenez l'équipe technique.",
    );
  }
}
