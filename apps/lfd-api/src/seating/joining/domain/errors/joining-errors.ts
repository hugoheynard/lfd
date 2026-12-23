import {
  BusinessError,
  DomainError,
  ResourceNotFoundError,
} from "../../../../platform/shared/errors/app-error.js";

/** Inconnu, d'une autre soirée, ou d'une réservation annulée : la même réponse. */
export class UnknownPartyCodeError extends ResourceNotFoundError {
  constructor() {
    super(
      "seating.party_code.unknown",
      "Ce code n'existe pas pour cette soirée : vérifiez-le avec la personne qui vous l'a donné.",
    );
  }
}

/** Un code mal tiré : c'est le code qui se trompe, pas la personne. */
export class InvalidPartyCodeError extends DomainError {
  constructor() {
    super("seating.party_code.invalid", "Ce code de tablée n'a pas la forme attendue.");
  }
}

/** Inconnue, ou sans objet : une réservation est annulée, ou les deux sont déjà réunies. */
export class PartyRequestNotFoundError extends ResourceNotFoundError {
  constructor() {
    super(
      "seating.party_request.not_found",
      "Cette demande n'attend plus : une des réservations est annulée, ou elles sont déjà réunies. Rechargez le plan.",
    );
  }
}

export class PartyRequestAlreadyDecidedError extends BusinessError {
  constructor(accepted: boolean) {
    super(
      "seating.party_request.already_decided",
      `Quelqu'un a déjà ${accepted ? "accepté" : "refusé"} cette demande : rechargez le plan. Pour changer d'avis, réunissez ou séparez les réservations à la main.`,
    );
  }
}
