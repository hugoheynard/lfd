import { Injectable } from "@nestjs/common";

import { UnitOfWork } from "../../../platform/database/unit-of-work.js";
import type { WriteTicket } from "../../../platform/journal/scoped-journal.js";
import type { SeatingApplication, SeatingRef } from "../../channels/subjects/index.js";
import { SeatingJournal } from "../../journal/seating-journal.js";
import type { SeatingPlan } from "../domain/entities/seating-plan.js";
import { SeatingPlanNotOpenError } from "../domain/errors/plan-errors.js";
import { SeatingPlanRepository } from "../domain/ports/seating-plan.repository.js";
import { planEntry, type PlanFact } from "./plan-desk.js";

/** Ce qu'un geste a fait, et ce qu'il écrit à côté du plan. */
export interface PlanGesture {
  readonly fact: PlanFact;
  readonly save?: (ticket: WriteTicket) => Promise<void>;
}

/**
 * Un geste qui relit autre chose sous le verrou du plan — un code, une demande —
 * et l'écrit avec lui. Le mur est à l'appelant : l'équipe passe par
 * `SeatingWalls.subject`, un client par son application.
 */
@Injectable()
export class LockedPlans {
  constructor(
    private readonly plans: SeatingPlanRepository,
    private readonly journal: SeatingJournal,
    private readonly uow: UnitOfWork,
  ) {}

  /**
   * @param work `null` : rien n'a changé, rien ne s'écrit ni ne s'inscrit.
   * @throws {SeatingPlanNotOpenError}
   */
  async change(
    ref: SeatingRef,
    application: SeatingApplication,
    work: (plan: SeatingPlan) => Promise<PlanGesture | null>,
  ): Promise<void> {
    await this.uow.run(async () => {
      const plan = await this.plans.load(ref, () => application.liveBookings(ref.id));
      if (plan === null) {
        throw new SeatingPlanNotOpenError();
      }
      const { version } = plan.toPersistence();
      const gesture = await work(plan);
      if (gesture === null) {
        return;
      }
      const ticket = await this.journal.trace(planEntry(ref, gesture.fact));
      if (plan.toPersistence().version !== version) {
        await this.plans.save(plan, ticket);
      }
      await gesture.save?.(ticket);
    });
  }
}
