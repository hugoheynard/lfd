import {
  BusinessError,
  DomainError,
  ResourceNotFoundError,
  TechnicalError,
} from "../../../../platform/shared/errors/app-error.js";

/**
 * Inconnue, en brouillon, archivée, pas encore en ligne, ou une séance qui
 * n'est pas la sienne : la même réponse, pour ne rien dire de ce que l'équipe
 * prépare.
 */
export class RegistrationTargetNotFoundError extends ResourceNotFoundError {
  constructor() {
    super(
      "folie_event.registration.not_found",
      "Cette soirée ou cette séance n'existe pas, ou n'est pas encore en ligne : rechargez la page de la soirée.",
    );
  }
}

/**
 * La séance refuse l'inscription (`plan-e2.md`, § 5.3), en disant pourquoi.
 * Dit à tout le monde de la même façon : rien n'y dépend de l'adresse.
 */
export class RegistrationClosedError extends BusinessError {
  constructor(reason: string) {
    super("folie_event.registration.closed", reason);
  }
}

/** Un tarif payant ne s'inscrit pas : la vente arrive avec le paiement (E4). */
export class PaidTicketTypeError extends BusinessError {
  constructor() {
    super(
      "folie_event.registration.paid_ticket_type",
      "Ce tarif est payant : il ne se prend pas par une inscription. Choisissez un tarif gratuit.",
    );
  }
}

/** Une demande mal formée : un nom vide, une adresse illisible, trop de places. */
export class InvalidRegistrationError extends DomainError {
  constructor(reason: string) {
    super("folie_event.registration.invalid", reason);
  }
}

/** Le même identifiant de demande, déjà servi pour un autre contenu (`plan-e2.md`, § 5.2). */
export class RegistrationRequestReusedError extends BusinessError {
  constructor() {
    super(
      "folie_event.registration.request_reused",
      "Cette demande a déjà été enregistrée avec d'autres informations : rechargez la page, puis inscrivez-vous de nouveau.",
    );
  }
}

/**
 * La société de l'événement n'a pas de nom au registre des sociétés : le billet
 * ne dirait pas qui l'émet (`plan-e2.md`, § 5.6). Rien n'est écrit.
 */
export class TicketIssuerUnknownError extends TechnicalError {
  constructor(legalEntityId: string) {
    super(
      "folie_event.registration.issuer_unknown",
      `La société ${legalEntityId} de cet événement est introuvable au registre des sociétés : aucun billet n'a été émis. Signalez-le à l'équipe technique.`,
    );
  }
}
