import {
  BusinessError,
  DomainError,
  ResourceNotFoundError,
} from "../../../../../platform/shared/errors/app-error.js";

export class EventNotFoundError extends ResourceNotFoundError {
  constructor() {
    super(
      "folie_event.event.not_found",
      "Cet événement n'existe pas, ou il appartient à une société que vous ne gérez pas : rechargez la liste des événements.",
    );
  }
}

export class EventNotEditableError extends BusinessError {
  constructor(title: string) {
    super(
      "folie_event.event.not_editable",
      `« ${title} » n'est plus un brouillon : repassez-le en brouillon avant de le modifier.`,
    );
  }
}

export class InvalidEventSlugError extends DomainError {
  constructor(max: number) {
    super(
      "folie_event.event.slug_invalid",
      `L'adresse de la page s'écrit en minuscules, chiffres et tirets, sans espace ni accent, en ${String(max)} caractères au plus (exemple : soiree-annees-80).`,
    );
  }
}

/** Ne dit pas qui la tient : ce peut être l'événement d'une autre société. */
export class EventSlugTakenError extends BusinessError {
  constructor(slug: string) {
    super(
      "folie_event.event.slug_taken",
      `L'adresse « ${slug} » est déjà prise, ou l'a été par un autre événement : choisissez-en une autre.`,
    );
  }
}

export class NonexistentLocalTimeError extends DomainError {
  constructor(day: string, time: string) {
    super(
      "folie_event.event.local_time_nonexistent",
      `Le ${day}, ${time} n'existe pas : les horloges passent à l'heure d'été cette nuit-là. Choisissez une autre heure.`,
    );
  }
}

export class InvalidSessionError extends DomainError {
  constructor(reason: string) {
    super("folie_event.event.session_invalid", reason);
  }
}

export class InvalidTicketTypeError extends DomainError {
  constructor(reason: string) {
    super("folie_event.event.ticket_type_invalid", reason);
  }
}

/** Une ligne renvoyée avec un identifiant que l'événement n'a pas, ou plus. */
export class UnknownEventLineError extends BusinessError {
  constructor(kind: "séance" | "tarif") {
    super(
      "folie_event.event.line_unknown",
      `Un élément de type « ${kind} » n'est plus dans cet événement : rechargez la page, puis refaites votre changement.`,
    );
  }
}

export class QuotaAboveCapacityError extends BusinessError {
  constructor(ticketType: string, quota: number, capacity: number) {
    super(
      "folie_event.event.quota_above_capacity",
      `Le tarif « ${ticketType} » met ${String(quota)} places en vente, mais les séances n'en comptent que ${String(capacity)} : baissez le quota du tarif, ou augmentez les places d'une séance.`,
    );
  }
}

export class VenueNotSelectableError extends BusinessError {
  constructor() {
    super(
      "folie_event.event.venue_not_selectable",
      "Ce lieu est archivé, ou n'appartient pas à la société de l'événement : choisissez un lieu en service de cette société.",
    );
  }
}

export class ThemeNotSelectableError extends BusinessError {
  constructor() {
    super(
      "folie_event.event.theme_not_selectable",
      "Ce thème est archivé, ou n'appartient pas à la société de l'événement : choisissez un thème en service de cette société.",
    );
  }
}

export class CopyDayRequiredError extends DomainError {
  constructor() {
    super(
      "folie_event.event.copy_day_required",
      "Donnez le jour de la copie : l'événement a des séances, et elles suivront ce jour.",
    );
  }
}
