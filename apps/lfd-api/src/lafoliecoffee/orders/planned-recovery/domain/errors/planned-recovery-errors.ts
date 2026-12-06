import {
  BusinessError,
  ResourceNotFoundError,
} from "../../../../../platform/shared/errors/app-error.js";

/**
 * La colonne n'est plus à reprendre : reprise depuis, son jour passé, ou elle
 * n'a jamais été manquée faute de mode et d'heure.
 */
export class UnroutedPlannedColumnNotFoundError extends ResourceNotFoundError {
  constructor(readonly columnId: string) {
    super(
      "orders.planned_recovery.not_found",
      "Cette commande planifiée n'est plus à reprendre : elle a peut-être déjà été passée, ou son jour est passé. Rechargez la liste.",
    );
  }
}

/**
 * La société a déjà une saisie en cours : on n'écrase jamais celle d'un
 * collègue. Elle se reprend ou se jette d'abord.
 */
export class OrderDraftAlreadyOpenError extends BusinessError {
  constructor(
    readonly companyId: string,
    companyName: string,
    savedByName: string | null,
  ) {
    const by = savedByName === null ? "" : ` (enregistrée par ${savedByName})`;
    super(
      "orders.planned_recovery.draft_open",
      `Une saisie est déjà en cours pour ${companyName}${by}. Reprenez-la ou jetez-la avant de reprendre la commande planifiée.`,
    );
  }
}
