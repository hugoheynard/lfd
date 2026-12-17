import type { CompanyScope } from "../../../access/domain/company-scope.js";
import type { Event } from "../entities/event.js";

/** Le port d'écriture : l'agrégat entre et sort, dans le périmètre de la personne. */
export abstract class EventRepository {
  /** L'événement, sa ligne verrouillée ; `null` s'il n'existe pas ou est hors périmètre. */
  abstract load(id: string, scope: CompanyScope): Promise<Event | null>;

  /**
   * Ceux qui existent dans le périmètre, leurs lignes verrouillées **dans
   * l'ordre de leurs identifiants** : deux gestes groupés ne se bloquent pas.
   */
  abstract loadAll(ids: readonly string[], scope: CompanyScope): Promise<readonly Event[]>;

  /** N'écrit que l'état, le motif et la version d'événements déjà chargés. */
  abstract saveStandings(events: readonly Event[], scope: CompanyScope): Promise<void>;

  /**
   * Écrit l'événement, ses séances et ses tarifs ; une ligne disparue de la
   * liste est archivée `at`, jamais supprimée.
   *
   * @throws {EventSlugTakenError} l'adresse est, ou a été, celle d'un autre.
   */
  abstract save(event: Event, scope: CompanyScope, at: Date): Promise<void>;
}
