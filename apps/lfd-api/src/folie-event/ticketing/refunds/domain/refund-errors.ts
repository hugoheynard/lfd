import { BusinessError, DomainError } from "../../../../platform/shared/errors/app-error.js";

/**
 * Une position de remboursement incohérente : c'est `payment` ou le code qui
 * se trompe, pas la personne. La transaction de `payment` est défaite, et
 * l'issue se rejoue quand la position est juste.
 */
export class InvalidOrderRefundError extends DomainError {
  constructor(reason: string) {
    super("folie_event.order_refund.invalid", reason);
  }
}

/** Une décision mal formée : c'est le code qui se trompe, pas la personne. */
export class InvalidRefundDecisionError extends DomainError {
  constructor(reason: string) {
    super("folie_event.refund_decision.invalid", reason);
  }
}

/** Rembourser une commande qui n'a rien à rendre par ce geste. */
export class PurchaseNotRefundableError extends BusinessError {
  constructor(reason: string) {
    super("folie_event.refund.purchase_not_refundable", reason);
  }
}

/** Un billet demandé qui n'est pas un billet de cette commande. */
export class RefundTicketNotInPurchaseError extends BusinessError {
  constructor(ticketId: string) {
    super(
      "folie_event.refund.ticket_not_in_purchase",
      `Le billet ${ticketId} n'appartient pas à cette commande : rechargez la commande et choisissez parmi ses billets.`,
    );
  }
}

/** Un billet déjà remboursé : l'argent est déjà demandé à `payment`. */
export class TicketAlreadyRefundedError extends BusinessError {
  constructor(ticketId: string) {
    super(
      "folie_event.refund.ticket_already_refunded",
      `Le billet ${ticketId} est déjà remboursé : rien n'est reparti. Rechargez la commande pour voir ce qui reste à rembourser.`,
    );
  }
}

/** Un billet donné : c'est celui du nouveau porteur qui se rend, vers la carte qui a payé. */
export class TransferredTicketNotRefundableError extends BusinessError {
  constructor(ticketId: string) {
    super(
      "folie_event.refund.ticket_transferred",
      `Le billet ${ticketId} a été donné à quelqu'un : il ne se rembourse plus. Remboursez le billet du nouveau porteur, qui figure dans la même commande.`,
    );
  }
}

/** Un billet revendu : la vente rembourse elle-même son vendeur, du montant convenu. */
export class ResoldTicketNotRefundableError extends BusinessError {
  constructor(ticketId: string) {
    super(
      "folie_event.refund.ticket_resold",
      `Le billet ${ticketId} a été revendu : son vendeur est remboursé par la revente, pas par ce geste. S'il ne l'est pas encore, relancez-le depuis « À rembourser ».`,
    );
  }
}

/**
 * Un billet reporté : il a été réémis à la nouvelle séance, et son argent
 * avec lui. C'est le billet réémis qui se rend.
 */
export class RescheduledTicketNotRefundableError extends BusinessError {
  constructor(ticketId: string) {
    super(
      "folie_event.refund.ticket_rescheduled",
      `Le billet ${ticketId} a été reporté à une nouvelle séance : il ne se rembourse plus. Remboursez le billet réémis à sa place, qui figure dans la même commande.`,
    );
  }
}

/** Un billet a changé pendant le geste (entré à la porte, annulé ailleurs) : rien n'est fait. */
export class RefundTicketsChangedError extends BusinessError {
  constructor() {
    super(
      "folie_event.refund.tickets_changed",
      "Un billet de cette commande vient de changer (entré à la porte ou annulé par quelqu'un d'autre) : rien n'est remboursé. Rechargez la commande et recommencez.",
    );
  }
}
