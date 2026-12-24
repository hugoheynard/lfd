import type { CompanyScope } from "../../../access/domain/company-scope.js";
import type { DateOrigin } from "../entities/event-origin.js";
import type { Event } from "../entities/event.js";

/**
 * Les événements d'un rendez-vous, vus par son calendrier. À n'appeler
 * qu'**après** avoir verrouillé le rendez-vous : c'est ce verrou qui empêche de
 * préparer un jour pendant qu'on le saute.
 */
export abstract class RecurringDates {
  /** L'événement né de ce jour d'un créneau, sa ligne verrouillée ; `null` s'il n'est pas préparé. */
  abstract load(
    recurringEventId: string,
    at: Pick<DateOrigin, "slotId" | "day">,
    scope: CompanyScope,
  ): Promise<Event | null>;

  /** Toutes ses dates, écartées comprises, verrouillées dans l'ordre de leurs identifiants. */
  abstract loadAll(recurringEventId: string, scope: CompanyScope): Promise<readonly Event[]>;

  /** Crée tout le lot, en un nombre d'écritures qui n'en dépend pas. */
  abstract insertAll(events: readonly Event[], scope: CompanyScope): Promise<void>;

  /**
   * Réécrit tout le lot, contenu et état, en un nombre d'écritures qui n'en
   * dépend pas. Une ligne disparue est archivée `at`. L'adresse ne change pas.
   */
  abstract saveAll(events: readonly Event[], scope: CompanyScope, at: Date): Promise<void>;
}
