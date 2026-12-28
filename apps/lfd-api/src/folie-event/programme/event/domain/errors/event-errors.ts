import {
  BusinessError,
  DomainError,
  ResourceNotFoundError,
} from "../../../../../platform/shared/errors/app-error.js";
import type { EventStatus, EventTransition } from "../entities/event-lifecycle.js";

/** Où en est l'événement, et ce qu'on peut en faire : la fin de chaque refus. */
const WHAT_REMAINS: Readonly<Record<EventStatus, string>> = {
  draft: "c'est un brouillon, il se publie ou s'archive.",
  published: "il est publié, il se suspend, repasse en brouillon ou s'annule.",
  paused: "il est suspendu, il se reprend, repasse en brouillon ou s'annule.",
  cancelled: "il est annulé, et c'est définitif. Copiez-le pour refaire la soirée.",
  archived: "il est archivé, restaurez-le d'abord.",
};

const REFUSED_GESTURE: Readonly<Record<EventTransition, string>> = {
  publish: "publier",
  withdraw: "repasser en brouillon",
  pause: "suspendre",
  resume: "reprendre",
  cancel: "annuler",
  archive: "archiver",
  restore: "restaurer",
};

export class EventNotFoundError extends ResourceNotFoundError {
  constructor() {
    super(
      "folie_event.event.not_found",
      "Cet événement n'existe pas, ou il appartient à une société que vous ne gérez pas : rechargez la liste des événements.",
    );
  }
}

/** Annulé ou archivé : plus rien ne s'y change. */
export class EventNotEditableError extends BusinessError {
  constructor(title: string, status: EventStatus) {
    super(
      "folie_event.event.not_editable",
      `« ${title} » ne peut plus être modifié : ${WHAT_REMAINS[status]}`,
    );
  }
}

/** Publié ou suspendu : où et quand ne bougent pas sous les yeux du public. */
export class DraftRequiredError extends BusinessError {
  constructor(title: string) {
    super(
      "folie_event.event.draft_required",
      `Le lieu et les séances de « ${title} » ne changent qu'en brouillon : repassez-le en brouillon, corrigez, puis publiez-le à nouveau.`,
    );
  }
}

export class IllegalEventTransitionError extends BusinessError {
  constructor(title: string, status: EventStatus, transition: EventTransition) {
    super(
      "folie_event.event.transition_illegal",
      `Impossible de ${REFUSED_GESTURE[transition]} « ${title} » : ${WHAT_REMAINS[status]}`,
    );
  }
}

/** Tous les manques d'un coup : l'équipe les règle en une fois. */
export class EventNotPublishableError extends BusinessError {
  constructor(title: string, missing: readonly string[]) {
    super(
      "folie_event.event.not_publishable",
      `« ${title} » n'est pas prêt à être publié : ${missing.join(" ; ")}.`,
    );
  }
}

export class EventMustStayPublishableError extends BusinessError {
  constructor(title: string, missing: readonly string[]) {
    super(
      "folie_event.event.must_stay_publishable",
      `« ${title} » est en ligne et doit rester complet : ${missing.join(" ; ")}. Pour enregistrer quand même, repassez-le d'abord en brouillon.`,
    );
  }
}

/** Une publication groupée refusée : aucune n'est partie, chaque refus est nommé. */
export class EventsNotPublishedError extends BusinessError {
  constructor(refusals: readonly string[]) {
    super(
      "folie_event.event.batch_not_published",
      `Aucun événement n'a été publié. ${refusals.join(" — ")}`,
    );
  }
}

/** Deux créations ont voulu la même adresse au même instant. */
export class DatesConflictError extends BusinessError {
  constructor() {
    super(
      "folie_event.event.dates_conflict",
      "Une adresse de page vient d'être prise par un autre événement, et aucune date n'a été créée : recommencez.",
    );
  }
}

/** Archiver ou restaurer une date contredirait le calendrier de son rendez-vous. */
export class DateOfRecurringEventError extends BusinessError {
  constructor(label: string) {
    super(
      "folie_event.event.date_of_recurring_event",
      `${label} est une date d'événement récurrent : sautez ou reprenez ce jour depuis le calendrier de l'événement récurrent.`,
    );
  }
}

export class DateNotRewritableError extends BusinessError {
  constructor(label: string, status: EventStatus) {
    super(
      "folie_event.event.date_not_rewritable",
      `L'événement récurrent ne peut plus changer ${label} : ${WHAT_REMAINS[status]} Cette date se change sur l'événement lui-même.`,
    );
  }
}

export class HandEditedDateError extends BusinessError {
  constructor(label: string) {
    super(
      "folie_event.event.date_hand_edited",
      `${label} a été modifié à la main : confirmez pour l'écarter quand même. Son contenu reste, et reviendra si vous reprenez ce jour.`,
    );
  }
}

export class InvalidCancellationReasonError extends DomainError {
  constructor(max: number) {
    super(
      "folie_event.event.cancellation_reason_invalid",
      `Donnez le motif de l'annulation, en ${String(max)} caractères au plus.`,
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

/** « 1 place prise », « 12 places prises ». */
function places(count: number): string {
  return count === 1 ? "1 place prise" : `${String(count)} places prises`;
}

/** Des places sont prises : le public y compte, la fiche ne redevient pas un brouillon. */
export class EventHasTakenSeatsError extends BusinessError {
  constructor(title: string, taken: number) {
    super(
      "folie_event.event.seats_taken",
      `« ${title} » a déjà ${places(taken)} : il ne repasse plus en brouillon. Suspendez-le pour arrêter les inscriptions, ou annulez-le.`,
    );
  }
}

export class TicketTypeHasTakenSeatsError extends BusinessError {
  constructor(ticketType: string, taken: number) {
    super(
      "folie_event.event.ticket_type_seats_taken",
      `Le tarif « ${ticketType} » a déjà ${places(taken)} : il ne s'enlève plus. Pour arrêter sa vente, fermez-la par sa date de fin, ou baissez son quota à ${String(taken)}.`,
    );
  }
}

/** Gratuit reste gratuit pour ses inscrits (`plan-e4.md`, § 5.1). */
export class FreeTicketTypeStaysFreeError extends BusinessError {
  constructor(ticketType: string, taken: number) {
    super(
      "folie_event.event.free_ticket_type_stays_free",
      `Le tarif « ${ticketType} » a déjà ${places(taken)} à 0 € : il ne devient pas payant. Pour vendre, ajoutez un autre tarif, payant.`,
    );
  }
}

export class QuotaBelowTakenError extends BusinessError {
  constructor(ticketType: string, quota: number, taken: number) {
    super(
      "folie_event.event.quota_below_taken",
      `Le tarif « ${ticketType} » a déjà ${places(taken)} : son quota ne descend pas à ${String(quota)}. Donnez-lui au moins ${String(taken)}.`,
    );
  }
}

export class SessionHasTakenSeatsError extends BusinessError {
  constructor(session: string, taken: number) {
    super(
      "folie_event.event.session_seats_taken",
      `La séance du ${session} a déjà ${places(taken)} : elle ne s'enlève plus. Suspendez ou annulez l'événement.`,
    );
  }
}

export class CapacityBelowTakenError extends BusinessError {
  constructor(session: string, capacity: number, taken: number) {
    super(
      "folie_event.event.capacity_below_taken",
      `La séance du ${session} a déjà ${places(taken)} : sa capacité ne descend pas à ${String(capacity)}. Donnez-lui au moins ${String(taken)} places.`,
    );
  }
}
