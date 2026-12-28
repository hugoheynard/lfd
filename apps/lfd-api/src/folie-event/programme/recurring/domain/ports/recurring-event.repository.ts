import type { CompanyScope } from "../../../access/domain/company-scope.js";
import type { RecurringEvent } from "../entities/recurring-event.js";

/** Le port d'écriture : l'agrégat entre et sort, dans le périmètre de la personne. */
export abstract class RecurringEventRepository {
  /**
   * Le rendez-vous, sa ligne verrouillée jusqu'à la fin du geste ; `null` s'il
   * n'existe pas ou est hors périmètre. Toujours **avant** de toucher ses dates.
   */
  abstract load(id: string, scope: CompanyScope): Promise<RecurringEvent | null>;

  abstract insert(recurring: RecurringEvent, scope: CompanyScope): Promise<void>;

  /** Écrit les réglages, la rotation et les tarifs modèles ; un tarif disparu est archivé `at`. */
  abstract savePlan(recurring: RecurringEvent, scope: CompanyScope, at: Date): Promise<void>;

  /** Écrit la version et les jours notés, rien d'autre. */
  abstract saveCalendar(recurring: RecurringEvent, scope: CompanyScope): Promise<void>;
}
