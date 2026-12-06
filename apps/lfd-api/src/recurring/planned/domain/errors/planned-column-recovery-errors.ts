import {
  BusinessError,
  ResourceNotFoundError,
} from "../../../../platform/shared/errors/app-error.js";

/**
 * La colonne n'est plus une commande manquée faute de mode et d'heure — déjà
 * reprise, ou écrite ailleurs depuis sa lecture : l'équipe ne la reprend plus,
 * et la commande saisie s'annule avec sa transaction.
 */
export class PlannedColumnNotRecoverableError extends BusinessError {
  constructor(readonly columnId: string) {
    super(
      "planner.column.not_recoverable",
      "Cette commande planifiée a déjà été passée : détachez-la pour passer une commande ordinaire.",
    );
  }
}

/**
 * La saisie porte un autre jour que la colonne qu'elle reprend : une commande
 * du mercredi ne solde pas la colonne du mardi.
 */
export class PlannedColumnDayMismatchError extends BusinessError {
  constructor(readonly day: string) {
    super(
      "planner.column.day_mismatch",
      `Cette saisie reprend la commande planifiée du ${day} : gardez ce jour, ou détachez-la.`,
    );
  }
}

/**
 * La colonne nommée par la saisie n'est pas une colonne de ce client — absente,
 * ou d'une autre société : le mur répond comme si elle n'existait pas.
 */
export class PlannedColumnNotFoundForRecoveryError extends ResourceNotFoundError {
  constructor(readonly columnId: string) {
    super(
      "planner.column.not_found",
      "Cette commande planifiée n'existe pas pour ce client : détachez-la pour passer une commande ordinaire.",
    );
  }
}
