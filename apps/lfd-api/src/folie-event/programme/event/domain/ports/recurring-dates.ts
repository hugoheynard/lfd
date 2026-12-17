import type { CompanyScope } from "../../../access/domain/company-scope.js";
import type { Event } from "../entities/event.js";

/**
 * Les événements d'un rendez-vous, vus par son calendrier. À n'appeler
 * qu'**après** avoir verrouillé le rendez-vous : c'est ce verrou qui empêche de
 * préparer un jour pendant qu'on le saute.
 */
export abstract class RecurringDates {
  /** L'événement né de ce jour, sa ligne verrouillée ; `null` s'il n'est pas préparé. */
  abstract load(recurringEventId: string, day: string, scope: CompanyScope): Promise<Event | null>;

  /** Les jours qui ont déjà leur événement, quel que soit son état. */
  abstract preparedDays(
    recurringEventId: string,
    scope: CompanyScope,
  ): Promise<ReadonlySet<string>>;

  /** Crée tout le lot, en un nombre d'écritures qui n'en dépend pas. */
  abstract insertAll(events: readonly Event[], scope: CompanyScope): Promise<void>;
}
