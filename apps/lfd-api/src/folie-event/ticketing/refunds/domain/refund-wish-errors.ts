import {
  BusinessError,
  DomainError,
  ResourceNotFoundError,
} from "../../../../platform/shared/errors/app-error.js";

/** Une demande mal formée ou relue incohérente : c'est le code qui se trompe, pas la personne. */
export class InvalidRefundWishError extends DomainError {
  constructor(reason: string) {
    super("folie_event.refund_wish.invalid", reason);
  }
}

/** Un billet gratuit ou offert : il n'y a pas d'argent à rendre, il se rend sans demande. */
export class RefundWishForUnpaidTicketError extends BusinessError {
  constructor() {
    super(
      "folie_event.refund_wish.unpaid_ticket",
      "Ce billet n'a pas été payé : il n'y a rien à rembourser. Si vous ne venez plus, rendez-le avec « Je ne viens plus ».",
    );
  }
}

/** Un billet reçu de quelqu'un : l'argent ne peut revenir qu'à la carte qui a payé. */
export class RefundWishForGivenTicketError extends BusinessError {
  constructor() {
    super(
      "folie_event.refund_wish.given_ticket",
      "Ce billet vous a été donné : son remboursement revient à la personne qui l'a payé. Demandez-lui d'écrire à l'organisateur.",
    );
  }
}

/** Un billet donné : tant que la séance n'est pas reportée, il est à qui l'a reçu. */
export class RefundWishForGivenAwayTicketError extends BusinessError {
  constructor() {
    super(
      "folie_event.refund_wish.given_away",
      "Vous avez donné ce billet : son remboursement ne se demande plus en ligne. Écrivez à l'organisateur pour toute demande particulière.",
    );
  }
}

/** L'organisateur n'a pas ouvert le remboursement à la demande pour cette soirée. */
export class BuyerRefundNotOfferedError extends BusinessError {
  constructor() {
    super(
      "folie_event.refund_wish.not_offered",
      "L'organisateur ne propose pas le remboursement sur demande pour cette soirée : écrivez-lui pour toute demande particulière.",
    );
  }
}

/** Le délai de l'événement est passé : la demande arrive trop tard. */
export class BuyerRefundWindowClosedError extends BusinessError {
  constructor(deadline: { readonly day: string; readonly time: string }) {
    super(
      "folie_event.refund_wish.window_closed",
      `Le remboursement de ce billet se demandait jusqu'au ${deadline.day} à ${deadline.time} (heure de Paris) : il est trop tard. Écrivez à l'organisateur pour toute demande particulière.`,
    );
  }
}

/** Le billet est déjà annulé ou remboursé : il n'y a plus rien à demander. */
export class RefundWishTicketClosedError extends BusinessError {
  constructor() {
    super(
      "folie_event.refund_wish.ticket_closed",
      "Ce billet est déjà annulé ou remboursé : il n'y a plus rien à demander. Si un remboursement vous est dû, l'organisateur le suit.",
    );
  }
}

/** Une demande inconnue, ou d'une société que la personne ne gère pas : la même réponse. */
export class RefundWishNotFoundError extends ResourceNotFoundError {
  constructor() {
    super(
      "folie_event.refund_wish.not_found",
      "Une de ces demandes de remboursement n'existe pas, ou elle appartient à une société que vous ne gérez pas : rechargez la liste des demandes.",
    );
  }
}

/** Un lot de demandes de plusieurs événements : on valide les demandes d'une soirée à la fois. */
export class RefundWishesOfSeveralEventsError extends BusinessError {
  constructor() {
    super(
      "folie_event.refund_wish.several_events",
      "Ces demandes concernent plusieurs événements : validez les demandes d'un seul événement à la fois, depuis sa liste.",
    );
  }
}
