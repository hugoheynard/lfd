import {
  BusinessError,
  DomainError,
  ResourceNotFoundError,
} from "../../../../platform/shared/errors/app-error.js";

/** Une commande mal formée : c'est le code qui se trompe, pas la personne. */
export class InvalidPurchaseError extends DomainError {
  constructor(reason: string) {
    super("folie_event.purchase.invalid", reason);
  }
}

/** Payer une sélection gratuite : rien n'est à encaisser. */
export class PurchaseWithoutPriceError extends BusinessError {
  constructor() {
    super(
      "folie_event.purchase.without_price",
      "Ces places sont gratuites : il n'y a rien à payer. Inscrivez-vous depuis la page de la soirée.",
    );
  }
}

/** L'événement n'a pas choisi de compte qui encaisse : la vente ne peut pas aboutir. */
export class NoCardAccountForEventError extends BusinessError {
  constructor() {
    super(
      "folie_event.purchase.no_card_account",
      "Cette soirée ne peut pas encore être payée par carte : l'organisateur doit choisir le compte qui encaisse. Réessayez plus tard.",
    );
  }
}

/** L'argent est arrivé, aucune place n'a pu être donnée : ne jamais dire « vos billets sont émis ». */
export class PurchasePaidWithoutTicketsError extends BusinessError {
  constructor() {
    super(
      "folie_event.purchase.paid_without_tickets",
      "Votre paiement est bien arrivé, mais aucune place n'a pu vous être donnée : ne payez pas de nouveau. L'organisateur vous rembourse, ou l'a déjà fait.",
    );
  }
}

/** La commande est déjà payée : il n'y a plus rien à payer. */
export class PurchaseAlreadyPaidError extends BusinessError {
  constructor() {
    super(
      "folie_event.purchase.already_paid",
      "Cette commande est déjà payée : vos billets sont émis.",
    );
  }
}

/** Une commande inconnue, ou que ce secret n'ouvre pas : la même réponse. */
export class PurchaseNotFoundError extends ResourceNotFoundError {
  constructor() {
    super(
      "folie_event.purchase.not_found",
      "Cette commande n'existe pas, ou ce lien ne l'ouvre plus : recommencez depuis la page de la soirée.",
    );
  }
}

/** Une commande inconnue, ou d'une société que la personne ne gère pas : la même réponse. */
export class TeamPurchaseNotFoundError extends ResourceNotFoundError {
  constructor() {
    super(
      "folie_event.purchase.not_found_for_team",
      "Cette commande n'existe pas, ou elle appartient à une société que vous ne gérez pas : rechargez la liste « À rembourser ».",
    );
  }
}

/** Marquer remboursée une commande qui n'a rien à rendre. */
export class NothingToRefundError extends BusinessError {
  constructor() {
    super(
      "folie_event.purchase.nothing_to_refund",
      "Cette commande n'a rien à rembourser : elle n'est pas payée, ou ses billets sont tous valides. Annulez d'abord les billets à rembourser.",
    );
  }
}

/** Dire toute la commande remboursée ferait oublier l'argent de ses billets encore valides. */
export class ValidTicketsRemainError extends BusinessError {
  constructor(valid: number) {
    super(
      "folie_event.purchase.valid_tickets_remain",
      `Cette commande a encore ${String(valid)} billet(s) valable(s) : la dire remboursée en entier ferait perdre leur argent à l'acheteur si la soirée s'annulait. Remboursez les seuls billets annulés avec « Rembourser ». Si l'argent est déjà parti chez le prestataire, ne remboursez pas une seconde fois : laissez la commande dans cette liste.`,
    );
  }
}

/** Un billet revendu n'est pas encore remboursé à son vendeur : la commande n'est pas toute rendue. */
export class ResoldTicketsRemainError extends BusinessError {
  constructor(resold: number) {
    super(
      "folie_event.purchase.resold_tickets_remain",
      `Cette commande a ${String(resold)} billet(s) revendu(s) dont le vendeur attend encore l'argent, en plus d'un autre billet à rendre : la dire remboursée en entier en ferait oublier un. Cliquez d'abord sur « Relancer » pour le billet revendu, puis recommencez.`,
    );
  }
}

/** La liste « À rembourser » d'un événement inconnu, ou hors du mur. */
export class RefundsEventNotFoundError extends ResourceNotFoundError {
  constructor() {
    super(
      "folie_event.purchase.event_not_found",
      "Cet événement n'existe pas, ou il appartient à une société que vous ne gérez pas : rechargez la liste des événements.",
    );
  }
}

/**
 * Le compte que l'événement a choisi n'est pas prêt à encaisser pour sa
 * société (non rattaché, ou secrets manquants) : `payment` le refuserait.
 */
export class CardAccountNotReadyForEventError extends BusinessError {
  constructor() {
    super(
      "folie_event.purchase.card_account_not_ready",
      "Cette soirée ne peut pas être payée pour l'instant : le compte qui encaisse n'est pas prêt pour la société organisatrice. Vos places restent gardées jusqu'à leur échéance ; l'organisateur doit rattacher ou configurer ce compte.",
    );
  }
}
