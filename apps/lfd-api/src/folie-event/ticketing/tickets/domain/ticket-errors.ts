import {
  BusinessError,
  DomainError,
  ResourceNotFoundError,
} from "../../../../platform/shared/errors/app-error.js";

/**
 * Le jeton ne s'ouvre pas, ou le billet n'est pas de cette inscription : la
 * même réponse, pour qu'on ne devine pas un billet (`plan-e2.md`, § 8.1).
 */
export class TicketNotFoundError extends ResourceNotFoundError {
  constructor() {
    super(
      "folie_event.tickets.not_found",
      "Ce billet est introuvable : ouvrez de nouveau le lien reçu par e-mail, en entier.",
    );
  }
}

/** La séance a commencé : un billet ne se rend plus au public (`plan-e2.md`, § 5.1). */
export class SessionStartedError extends BusinessError {
  constructor() {
    super(
      "folie_event.tickets.session_started",
      "La soirée a commencé : ce billet ne peut plus être rendu. Pour une demande particulière, écrivez à l'organisateur.",
    );
  }
}

/** Un billet mal formé : c'est le code qui se trompe, pas la personne. */
export class InvalidTicketError extends DomainError {
  constructor(reason: string) {
    super("folie_event.tickets.invalid", reason);
  }
}

/** Un billet inconnu, ou d'une société que la personne ne gère pas : la même réponse. */
export class TeamTicketNotFoundError extends ResourceNotFoundError {
  constructor() {
    super(
      "folie_event.tickets.not_found_for_team",
      "Ce billet n'existe pas, ou il appartient à une société que vous ne gérez pas : rechargez la liste des inscrits.",
    );
  }
}

/** Le billet est entré : il a servi, il ne se rend ni ne s'annule plus (`plan-e3.md`, § 6.3). */
export class TicketAlreadyUsedError extends BusinessError {
  constructor() {
    super(
      "folie_event.tickets.already_used",
      "Ce billet a déjà servi à l'entrée : il ne se rend plus.",
    );
  }
}

/** Un billet annulé ou entré ne s'attribue plus : il n'attend plus personne. */
export class TicketNotAttributableError extends BusinessError {
  constructor(state: "used" | "cancelled") {
    super(
      "folie_event.tickets.not_attributable",
      state === "used"
        ? "Ce billet est déjà entré : le nom de la personne ne se change plus."
        : "Ce billet est annulé : il ne s'attribue plus. Rechargez la liste des inscrits.",
    );
  }
}

/** On corrige un nom, et le billet n'est attribué à personne. */
export class TicketNotAttributedError extends BusinessError {
  constructor() {
    super(
      "folie_event.tickets.not_attributed",
      "Ce billet n'est attribué à personne : il n'y a pas de nom à corriger. Dites d'abord qui vient avec ce billet.",
    );
  }
}

/** Quelqu'un d'autre a attribué ce billet entre la lecture et l'écriture. */
export class TicketAttributionMovedError extends BusinessError {
  constructor() {
    super(
      "folie_event.tickets.attribution_moved",
      "Ce billet vient d'être attribué par quelqu'un d'autre : rechargez la liste des inscrits, puis recommencez si besoin.",
    );
  }
}

/**
 * Un billet payé ne se rend pas par son porteur (`plan-e4.md`, § 13, point 3) :
 * la place se revendrait, l'argent resterait encaissé. L'équipe l'annule, et
 * la commande entre dans « À rembourser ».
 */
export class PaidTicketNotReturnableError extends BusinessError {
  constructor() {
    super(
      "folie_event.tickets.paid_not_returnable",
      "Un billet payé ne se rend pas en ligne : écrivez-nous pour un remboursement.",
    );
  }
}

/** Le renvoi vise une inscription ou une commande inconnue, ou hors du mur. */
export class ResendTargetNotFoundError extends ResourceNotFoundError {
  constructor() {
    super(
      "folie_event.tickets.resend_target_not_found",
      "Cette inscription ou cette commande n'existe pas, ou elle appartient à une société que vous ne gérez pas : rechargez la liste des inscrits.",
    );
  }
}

/** Plus aucun billet valide : il n'y a rien à montrer à l'entrée, rien ne part. */
export class NothingToResendError extends BusinessError {
  constructor() {
    super(
      "folie_event.tickets.nothing_to_resend",
      "Aucun billet valide à renvoyer : ils sont tous annulés ou déjà entrés. Pour une nouvelle place, offrez un billet depuis la liste des inscrits.",
    );
  }
}
