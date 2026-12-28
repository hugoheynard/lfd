import type { SeatingRef } from "../../../channels/subjects/index.js";
import type { PlanSnapshot } from "../entities/plan-snapshot.js";

/**
 * Les plans tels qu'ils sont en base, places des convives partis comprises : ce
 * que la reprise d'un report lit, puisque tous ses anciens convives le sont.
 */
export abstract class SeatingPlanSnapshots {
  /** `null` : le sujet n'a pas de plan. */
  abstract one(subject: SeatingRef): Promise<PlanSnapshot | null>;

  /** Combien de tables a chacun de ces sujets ; sans plan, il est absent. */
  abstract tableCounts(
    subjectType: string,
    subjectIds: readonly string[],
  ): Promise<ReadonlyMap<string, number>>;

  /** La date limite des clients, en heures avant le début ; `null` : pas de plan. */
  abstract guestDeadlineHours(subject: SeatingRef): Promise<number | null>;
}
