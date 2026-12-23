import {
  BusinessError,
  DomainError,
  ResourceNotFoundError,
} from "../../../../../platform/shared/errors/app-error.js";

export class RecurringEventNotFoundError extends ResourceNotFoundError {
  constructor() {
    super(
      "folie_event.recurring_event.not_found",
      "Cet événement récurrent n'existe pas, ou il appartient à une société que vous ne gérez pas : rechargez la liste des événements récurrents.",
    );
  }
}

/** Un réglage impossible : la cadence, la période, l'heure, un tarif ou les thèmes. */
export class InvalidRecurringSettingsError extends DomainError {
  constructor(reason: string) {
    super("folie_event.recurring_event.settings_invalid", reason);
  }
}

export class DayNotPlannedError extends BusinessError {
  constructor(day: string) {
    super(
      "folie_event.recurring_event.day_not_planned",
      `Le ${day} n'est pas un jour de cet événement récurrent : ajoutez-le d'abord, ou choisissez un jour du calendrier.`,
    );
  }
}

export class DayAlreadyPlannedError extends BusinessError {
  constructor(day: string, skipped: boolean) {
    super(
      "folie_event.recurring_event.day_already_planned",
      skipped
        ? `Le ${day} est déjà au calendrier, mais sauté : reprenez-le au lieu de l'ajouter.`
        : `Le ${day} est déjà au calendrier de cet événement récurrent.`,
    );
  }
}

export class DayOutOfPeriodError extends BusinessError {
  constructor(day: string, startsOn: string, endsOn: string) {
    super(
      "folie_event.recurring_event.day_out_of_period",
      `Le ${day} est hors de la période de l'événement récurrent : choisissez un jour du ${startsOn} au ${endsOn}.`,
    );
  }
}

export class DayPassedError extends BusinessError {
  constructor(day: string) {
    super(
      "folie_event.recurring_event.day_passed",
      `Le ${day} est passé ou c'est aujourd'hui : le calendrier ne se change qu'à partir de demain.`,
    );
  }
}

export class TooManyDaysError extends BusinessError {
  constructor(max: number) {
    super(
      "folie_event.recurring_event.too_many_days",
      `Un événement récurrent compte ${String(max)} dates au plus : créez-en un second pour les suivantes.`,
    );
  }
}

/** L'aperçu validé ne dit plus la vérité : une date a changé, est apparue ou a disparu. */
export class PreviewOutdatedError extends BusinessError {
  constructor() {
    super(
      "folie_event.recurring_event.preview_outdated",
      "Des dates ont changé depuis l'aperçu, et rien n'a été enregistré : relancez l'aperçu, puis validez.",
    );
  }
}

/** Ces dates sortiraient du calendrier alors qu'elles comptent pour quelqu'un. */
export class ChangeBlockedError extends BusinessError {
  constructor(labels: readonly string[]) {
    super(
      "folie_event.recurring_event.change_blocked",
      `Ce changement sortirait du calendrier des dates publiées ou modifiées à la main : ${labels.join(", ")}. Gardez leurs jours dans l'événement récurrent ; sinon, annulez les dates publiées et sautez les autres d'abord.`,
    );
  }
}

/** Le passage à l'heure d'été : une heure entière manque cette nuit-là. */
export class StartTimeMissingError extends BusinessError {
  constructor(days: readonly string[], time: string) {
    super(
      "folie_event.recurring_event.start_time_missing",
      `${time} n'existe pas le ${days.join(", le ")} (passage à l'heure d'été) : sautez ce jour, puis recommencez.`,
    );
  }
}

export class PreparationInterruptedError extends BusinessError {
  constructor() {
    super(
      "folie_event.recurring_event.preparation_interrupted",
      "La préparation a pris trop de temps, et aucune date n'a été créée : recommencez.",
    );
  }
}

/** L'écran renvoie un tarif modèle que le rendez-vous n'a pas, ou deux fois le même. */
export class UnknownTemplateError extends BusinessError {
  constructor() {
    super(
      "folie_event.recurring_event.template_unknown",
      "Un des tarifs n'est plus dans cet événement récurrent : rechargez la page, puis refaites votre changement.",
    );
  }
}
