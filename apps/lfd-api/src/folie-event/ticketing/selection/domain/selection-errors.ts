import {
  BusinessError,
  DomainError,
  ResourceNotFoundError,
  TechnicalError,
} from "../../../../platform/shared/errors/app-error.js";

/**
 * Une sélection inconnue, ou un secret qui ne l'ouvre pas : la même réponse,
 * pour ne pas laisser deviner une sélection.
 */
export class SelectionNotFoundError extends ResourceNotFoundError {
  constructor() {
    super(
      "folie_event.selection.not_found",
      "Cette sélection n'existe pas, ou ce lien ne l'ouvre plus : recommencez depuis la page de la soirée.",
    );
  }
}

/** Le temps de la sélection est passé : ses places sont rendues, ou vont l'être. */
export class SelectionExpiredError extends BusinessError {
  constructor() {
    super(
      "folie_event.selection.expired",
      "Le temps pour garder ces places est écoulé : recommencez une sélection depuis la page de la soirée, au prix du moment.",
    );
  }
}

/** La sélection est en cours de paiement, payée ou échue : elle ne change plus. */
export class SelectionClosedError extends BusinessError {
  constructor() {
    super(
      "folie_event.selection.closed",
      "Cette sélection ne se modifie plus : son paiement est engagé ou terminé. Pour d'autres places, ouvrez une nouvelle sélection.",
    );
  }
}

/** Une séance d'un autre événement ou d'une autre société que celui de la sélection. */
export class SelectionOtherEventError extends DomainError {
  constructor() {
    super(
      "folie_event.selection.other_event",
      "Une sélection ne porte que les séances d'une même soirée : ouvrez une autre sélection pour cette séance.",
    );
  }
}

/** Une autre sélection de cette adresse est en cours pour la soirée (`plan-e4.md`, § 13, point 1). */
export class SelectionAlreadyOpenError extends BusinessError {
  constructor() {
    super(
      "folie_event.selection.already_open",
      "Une sélection est déjà en cours pour cette adresse e-mail et cette soirée : reprenez-la depuis l'écran où vous l'avez ouverte, ou attendez la fin de son délai.",
    );
  }
}

/** Le secret d'une demande terminée, ou envoyé pour une autre soirée ou une autre adresse. */
export class SelectionSecretSpentError extends BusinessError {
  constructor() {
    super(
      "folie_event.selection.secret_spent",
      "Cette demande a déjà servi : rechargez la page de la soirée, puis recommencez.",
    );
  }
}

/** Trop de sélections ouvertes depuis la même connexion (`plan-e4.md`, § 13, points 1 et 2). */
export class TooManySelectionsError extends BusinessError {
  constructor() {
    super(
      "folie_event.selection.too_many",
      "Trop de sélections ont été ouvertes depuis cette connexion pour cette soirée : réessayez dans une demi-heure.",
    );
  }
}

/** Une sélection mal formée : une durée de garde hors bornes, des places à zéro. */
/** Payer une sélection vide : rien n'est gardé, rien n'est à payer. */
export class EmptySelectionError extends BusinessError {
  constructor() {
    super(
      "folie_event.selection.empty",
      "Cette sélection ne garde aucune place : ajoutez des places avant de payer.",
    );
  }
}

/**
 * Une place payante se facture (`plan-e5.md`, § 12.5) : sans adresse de
 * facturation, « payer » refuse avant d'engager quoi que ce soit.
 */
export class BillingDetailsRequiredError extends BusinessError {
  constructor() {
    super(
      "folie_event.selection.billing_required",
      "Chaque achat a sa facture : donnez votre adresse de facturation avant de payer.",
    );
  }
}

/** Une sélection mal formée : une durée de garde hors bornes, des places à zéro. */
export class InvalidSelectionError extends DomainError {
  constructor(reason: string) {
    super("folie_event.selection.invalid", reason);
  }
}

/**
 * Le plafond de l'adresse est dépassé : un signal, que le gestionnaire
 * rattrape TOUJOURS. Les places prises pour le vérifier sont rendues par
 * l'annulation, et la réponse reste 202, comme à l'inscription
 * (`plan-e2.md`, § 5.2).
 */
export class SelectionAddressCapReached extends BusinessError {
  constructor() {
    super("folie_event.selection.address_cap_reached", "Plafond de l'adresse atteint.");
  }
}

/**
 * Une garde que la sélection croyait tenir a déjà été rendue en base : la
 * sélection est verrouillée par tous les gestes qui rendent des gardes, donc
 * arriver ici est un défaut du code. Rien n'est écrit.
 */
export class SeatHoldAlreadyReleasedError extends TechnicalError {
  constructor() {
    super(
      "folie_event.selection.hold_already_released",
      "Une place gardée a été rendue ou payée deux fois : rien n'a été écrit. Signalez-le à l'équipe technique avec l'heure de l'opération.",
    );
  }
}
