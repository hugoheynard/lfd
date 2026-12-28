import {
  AuthorizationError,
  BusinessError,
  DomainError,
  ResourceNotFoundError,
} from "../../../../platform/shared/errors/app-error.js";

/** La séance n'existe pas, a été retirée, ou est d'une société que la personne ne gère pas : la même réponse. */
export class DoorSessionNotFoundError extends ResourceNotFoundError {
  constructor() {
    super(
      "folie_event.door.session_not_found",
      "Cette séance n'existe pas, ou elle appartient à une société que vous ne gérez pas : rechargez l'événement.",
    );
  }
}

/** Un accès inconnu, ou d'une société que la personne ne gère pas : la même réponse. */
export class DoorAccessNotFoundError extends ResourceNotFoundError {
  constructor() {
    super(
      "folie_event.door.access_not_found",
      "Cet accès de porte n'existe pas, ou il appartient à une société que vous ne gérez pas : rechargez la liste des accès.",
    );
  }
}

/** L'événement n'est ni publié ni suspendu : il n'a pas de porte à tenir (`plan-e3.md`, § 7.1). */
export class DoorEventNotOpenError extends BusinessError {
  constructor() {
    super(
      "folie_event.door.event_not_open",
      "Cet événement n'est ni publié ni suspendu : publiez-le avant d'ouvrir l'accès d'un téléphone de porte.",
    );
  }
}

/** La séance est finie : il n'y a plus personne à faire entrer. */
export class DoorSessionOverError extends BusinessError {
  constructor() {
    super(
      "folie_event.door.session_over",
      "Cette séance est finie : on n'ouvre plus d'accès de porte pour elle.",
    );
  }
}

/** Un libellé vide ou trop long : c'est la saisie qui se trompe. */
export class InvalidDoorAccessError extends DomainError {
  constructor(reason: string) {
    super("folie_event.door.invalid", reason);
  }
}

/**
 * Le code d'ouverture est faux, déjà lu, expiré, ou l'accès est coupé : la
 * même réponse, pour qu'on ne devine pas un code (`plan-e3.md`, § 7.2).
 */
export class DoorOpeningNotFoundError extends ResourceNotFoundError {
  constructor() {
    super(
      "folie_event.door.opening_not_found",
      "Ce code d'ouverture n'est pas valable : il a déjà servi, il a expiré, ou l'accès a été coupé. Demandez au responsable d'ouvrir un nouvel accès.",
    );
  }
}

/** Le code d'ouverture n'est gardé nulle part : un double envoi de la même création ne peut pas le remontrer. */
export class DoorOpeningAlreadyShownError extends BusinessError {
  constructor() {
    super(
      "folie_event.door.opening_already_shown",
      "Ce code d'ouverture a déjà été montré, et il n'est gardé nulle part : ouvrez un nouvel accès pour ce téléphone.",
    );
  }
}

/** Le jeton d'appareil est faux, coupé ou éteint : la même réponse, sans dire lequel. */
export class DoorAccessRefusedError extends AuthorizationError {
  constructor() {
    super(
      "folie_event.door.access_refused",
      "Ce téléphone n'a pas, ou plus, accès à la porte : demandez au responsable d'ouvrir un nouvel accès.",
    );
  }
}

/** L'accès vit encore, mais la séance est finie : il dépose ses passages, il ne scanne plus. */
export class DoorScanOverError extends AuthorizationError {
  constructor() {
    super(
      "folie_event.door.scan_over",
      "La séance est finie : ce téléphone peut encore envoyer ses passages, mais plus scanner.",
    );
  }
}
