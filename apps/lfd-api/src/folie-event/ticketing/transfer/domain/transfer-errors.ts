import {
  BusinessError,
  DomainError,
  ResourceNotFoundError,
} from "../../../../platform/shared/errors/app-error.js";

/** Un destinataire illisible, ou qui est déjà le porteur. */
export class InvalidTransferError extends DomainError {
  constructor(reason: string) {
    super("folie_event.transfer.invalid", reason);
  }
}

/** L'organisateur n'a pas ouvert la cession, ou pas pour cette sorte de billet. */
export class TransferNotAllowedError extends BusinessError {
  constructor(invitation: boolean) {
    super(
      "folie_event.transfer.not_allowed",
      invitation
        ? "Une invitation est à votre nom : elle ne se donne pas. Écrivez à l'organisateur, ou rendez-la avec « Je ne viens plus »."
        : "L'organisateur ne permet pas de donner les billets de cette soirée : écrivez-lui pour toute demande particulière.",
    );
  }
}

/** Le billet est annulé : il n'est plus à donner. */
export class TicketNotTransferableError extends BusinessError {
  constructor() {
    super(
      "folie_event.transfer.ticket_closed",
      "Ce billet est annulé : il ne se donne plus. Rechargez la page de vos billets.",
    );
  }
}

/**
 * Le nom du donneur part dans l'objet d'un e-mail, vers une adresse qu'il
 * choisit : un nom qui porte un lien en ferait un envoi publicitaire.
 */
export class GiverNameUnreadableError extends BusinessError {
  constructor() {
    super(
      "folie_event.transfer.giver_name",
      "Le nom inscrit sur ce billet ressemble à une adresse web : il ne peut pas être proposé. Écrivez à l'organisateur, qui corrigera.",
    );
  }
}

/** L'adresse du site n'est pas posée : le lien pour accepter n'existerait pas. */
export class TransferSiteMissingError extends BusinessError {
  constructor() {
    super(
      "folie_event.transfer.site_missing",
      "Donner un billet n'est pas encore possible sur ce site. Écrivez à l'organisateur, qui peut changer le nom de la personne qui vient.",
    );
  }
}

/** Une demande de remboursement attend : céder le billet en changerait le porteur sous elle. */
export class TicketAwaitingRefundError extends BusinessError {
  constructor() {
    super(
      "folie_event.transfer.awaiting_refund",
      "Vous avez demandé le remboursement de ce billet : il ne se donne plus tant que l'organisateur n'a pas répondu.",
    );
  }
}

/** Une offre court déjà pour ce billet : une seule à la fois. */
export class TicketAlreadyOfferedError extends BusinessError {
  constructor(recipientName: string) {
    super(
      "folie_event.transfer.already_offered",
      `Vous avez déjà proposé ce billet à ${recipientName} : reprenez-le d'abord, puis proposez-le à quelqu'un d'autre.`,
    );
  }
}

/** Trop d'offres pour un même billet : un e-mail part à chacune. */
export class TooManyTransferOffersError extends BusinessError {
  constructor() {
    super(
      "folie_event.transfer.too_many",
      "Ce billet a déjà été proposé trop de fois. Écrivez à l'organisateur, qui peut changer le nom de la personne qui vient.",
    );
  }
}

/** Le lien reçu n'ouvre aucune offre. */
export class TransferOfferNotFoundError extends ResourceNotFoundError {
  constructor() {
    super(
      "folie_event.transfer.not_found",
      "Ce lien n'ouvre aucun billet : ouvrez-le de nouveau depuis l'e-mail, en entier.",
    );
  }
}

/** L'offre n'est plus à prendre : reprise, ou le billet annulé, entré ou reporté depuis. */
export class TransferOfferClosedError extends BusinessError {
  constructor(giverName: string) {
    super(
      "folie_event.transfer.closed",
      `Ce billet n'est plus à prendre : ${giverName} l'a repris, ou il a changé depuis. Demandez-lui de vous le proposer de nouveau.`,
    );
  }
}
