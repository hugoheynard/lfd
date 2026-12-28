import { Injectable } from "@nestjs/common";

import { UnitOfWork } from "../../../platform/database/unit-of-work.js";
import type { SeatingRef, SeatingSubject } from "../../channels/subjects/index.js";
import { SeatingJournal, type SeatingJournalEntry } from "../../journal/seating-journal.js";
import { SeatingWalls } from "../../shared/application/seating-walls.js";
import type { SeatingPlan } from "../domain/entities/seating-plan.js";
import { SeatingPlanNotOpenError } from "../domain/errors/plan-errors.js";
import { SeatingPlanRepository } from "../domain/ports/seating-plan.repository.js";

/** Le plan qu'un geste vise, et qui le fait. */
export interface PlanTarget {
  readonly subject: SeatingRef;
  readonly staffUserId: string;
}

/** Ce qu'un geste a fait ; `null` : rien n'a changé, rien ne s'écrit ni ne s'inscrit. */
export interface PlanFact {
  readonly type: SeatingJournalEntry["type"];
  readonly details: Readonly<Record<string, unknown>>;
}

/** Le fait d'un geste sur un plan : le sujet opaque et des nombres, jamais un nom. */
export function planEntry(subject: SeatingRef, { type, details }: PlanFact): SeatingJournalEntry {
  return {
    type,
    subjectType: "seating_plan",
    subjectId: subject.id,
    payload: { planSubjectType: subject.type, ...details },
  };
}

/**
 * Ce que tous les gestes sur un plan partagent : le mur, le verrou de la
 * ligne, les billets du moment, puis l'écriture et sa trace, ensemble.
 */
@Injectable()
export class PlanDesk {
  constructor(
    private readonly walls: SeatingWalls,
    private readonly plans: SeatingPlanRepository,
    private readonly journal: SeatingJournal,
    private readonly uow: UnitOfWork,
  ) {}

  /**
   * @param seal appelé dans la transaction, juste après l'écriture
   *   (`OncePerIntent.runSealed`).
   * @throws {SeatingSubjectNotFoundError}
   * @throws {SeatingPlanNotOpenError}
   */
  async change(
    { subject: ref, staffUserId }: PlanTarget,
    work: (plan: SeatingPlan, subject: SeatingSubject) => PlanFact | null,
    seal?: () => Promise<void>,
  ): Promise<void> {
    const { subject, application } = await this.walls.subject(ref, staffUserId);
    await this.uow.run(async () => {
      const plan = await this.plans.load(ref, () => application.liveBookings(ref.id));
      if (plan === null) {
        throw new SeatingPlanNotOpenError();
      }
      const fact = work(plan, subject);
      if (fact !== null) {
        await this.plans.save(plan, await this.journal.trace(planEntry(ref, fact)));
      }
      await seal?.();
    });
  }
}
