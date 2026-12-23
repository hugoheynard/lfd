import {
  BusinessError,
  DomainError,
  ResourceNotFoundError,
} from "../../../../platform/shared/errors/app-error.js";

/** Au public : un lien faux ou inconnu, toujours la même réponse. */
export class InvitationNotFoundError extends ResourceNotFoundError {
  constructor() {
    super(
      "folie_event.invitation.not_found",
      "Ce lien d'invitation ne s'ouvre pas : vérifiez que vous l'avez copié en entier.",
    );
  }
}

/**
 * Au public : plus de place par ce lien, quelle qu'en soit la raison. Le visiteur
 * n'apprend ni les quotas de l'équipe, ni si quelqu'un d'autre a déjà un billet.
 */
export class InvitationOverError extends BusinessError {
  constructor() {
    super(
      "folie_event.invitation.over",
      "Il n'y a plus d'invitation par ce lien. Demandez-en une autre à la personne qui vous l'a donné. Si vous avez déjà la vôtre, elle est dans vos e-mails.",
    );
  }
}

export class InvalidOfferLinkError extends DomainError {
  constructor(reason: string) {
    super("folie_event.offer_link.invalid", reason);
  }
}

/** À l'équipe : l'événement, la séance, le tarif ou le lien n'est pas là, ou hors du mur. */
export class OfferLinkNotFoundError extends ResourceNotFoundError {
  constructor() {
    super(
      "folie_event.offer_link.not_found",
      "Cet événement, cette séance, ce tarif ou ce lien n'existe pas, ou il appartient à une société que vous ne gérez pas : rechargez la fiche de l'événement.",
    );
  }
}
