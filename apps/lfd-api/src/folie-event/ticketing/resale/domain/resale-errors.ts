import { instantToLocal } from "@lfd/contracts";

import {
  BusinessError,
  DomainError,
  ResourceNotFoundError,
} from "../../../../platform/shared/errors/app-error.js";

/** Un prix qui ne va pas, ou qu'on n'attendait pas. */
export class InvalidResalePriceError extends DomainError {
  constructor(reason: string) {
    super("folie_event.resale.invalid_price", reason);
  }
}

/** La revente est fermée : jamais ouverte, ou l'heure est passée. */
export class ResaleClosedError extends BusinessError {
  constructor() {
    super(
      "folie_event.resale.closed",
      "La revente des billets de cette soirée n'est pas ouverte, ou elle a fermé avant l'ouverture des portes. Votre billet reste valable.",
    );
  }
}

/** Ce billet-là ne se revend pas : gratuit, offert, reçu de quelqu'un, d'un tarif réservé. */
export class TicketNotResellableError extends BusinessError {
  constructor(reason: string) {
    super("folie_event.resale.not_resellable", reason);
  }
}

/** Il est déjà en vente, à d'autres conditions. */
export class TicketAlreadyListedError extends BusinessError {
  constructor() {
    super(
      "folie_event.resale.already_listed",
      "Ce billet est déjà en vente à un autre prix : retirez-le d'abord, puis remettez-le en vente.",
    );
  }
}

/** Proposé à quelqu'un : il ne peut pas être aux deux. */
export class TicketOfferedToSomeoneError extends BusinessError {
  constructor(recipientName: string) {
    super(
      "folie_event.resale.offered_to_someone",
      `Vous avez proposé ce billet à ${recipientName} : reprenez-le d'abord, puis mettez-le en vente.`,
    );
  }
}

/** En vente : le donner, ou en demander l'argent, demande de le retirer avant. */
export class TicketForSaleError extends BusinessError {
  constructor() {
    super(
      "folie_event.resale.ticket_for_sale",
      "Ce billet est en vente : retirez-le d'abord de la vente, puis recommencez.",
    );
  }
}

/** Une demande de remboursement attend. */
export class ResaleAwaitingRefundError extends BusinessError {
  constructor() {
    super(
      "folie_event.resale.awaiting_refund",
      "Vous avez demandé le remboursement de ce billet : il ne se met pas en vente tant que l'organisateur n'a pas répondu.",
    );
  }
}

/** Quelqu'un est en train de l'acheter : l'annonce est tenue jusqu'à la fin de son paiement. */
export class TicketBeingBoughtError extends BusinessError {
  constructor(until: Date, at: Date) {
    super(
      "folie_event.resale.being_bought",
      `Quelqu'un est en train d'acheter ce billet : rien n'est changé. ${
        until > at
          ? `Réessayez après ${hourOf(until)}, si l'achat n'a pas abouti.`
          : "Son temps est écoulé : réessayez dans quelques minutes."
      }`,
    );
  }
}

/** Il n'y a plus assez de billets en revente à ce tarif. */
export class ResaleTicketsGoneError extends BusinessError {
  constructor() {
    super(
      "folie_event.resale.gone",
      "Il n'y a plus assez de billets en revente à ce tarif : quelqu'un vient de les prendre. Rechargez la page.",
    );
  }
}

/** Nous avons encore des places : la revente attend qu'il n'y en ait plus. */
export class ResaleNotOfferedError extends BusinessError {
  constructor() {
    super(
      "folie_event.resale.not_offered",
      "Il reste des places à ce tarif : choisissez-les plutôt sur la page de la soirée.",
    );
  }
}

/** Une vente relue sans son annonce : c'est le code qui se trompe. */
export class ResaleListingNotFoundError extends ResourceNotFoundError {
  constructor() {
    super(
      "folie_event.resale.not_found",
      "Cette revente est introuvable : rechargez la page de l'événement.",
    );
  }
}

/** L'heure de Paris, celle du lieu. */
function hourOf(at: Date): string {
  return instantToLocal(at).time;
}
