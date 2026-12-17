import type { CompanyScope } from "../../../access/domain/company-scope.js";
import type { Event } from "../entities/event.js";

/** Le port d'écriture : l'agrégat entre et sort, dans le périmètre de la personne. */
export abstract class EventRepository {
  /** L'événement, sa ligne verrouillée ; `null` s'il n'existe pas ou est hors périmètre. */
  abstract load(id: string, scope: CompanyScope): Promise<Event | null>;

  /**
   * Écrit l'événement, ses séances et ses tarifs ; une ligne disparue de la
   * liste est archivée `at`, jamais supprimée.
   *
   * @throws {EventSlugTakenError} l'adresse est, ou a été, celle d'un autre.
   */
  abstract save(event: Event, scope: CompanyScope, at: Date): Promise<void>;
}
