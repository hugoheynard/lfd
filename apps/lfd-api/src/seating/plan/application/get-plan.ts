import type { SeatingPlanLookupView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import type { SeatingRef } from "../../channels/subjects/index.js";
import { SeatingWalls } from "../../shared/application/seating-walls.js";
import { SeatingPlanReader } from "../domain/ports/seating-plan.reader.js";
import { planView } from "./plan-view.js";

export class GetSeatingPlanQuery {
  constructor(
    readonly subject: SeatingRef,
    readonly staffUserId: string,
  ) {}
}

/** Le sujet et son plan s'il en a un. La place d'un billet mort n'y est plus, sans que rien ne s'écrive. */
@QueryHandler(GetSeatingPlanQuery)
export class GetSeatingPlanHandler implements IQueryHandler<
  GetSeatingPlanQuery,
  SeatingPlanLookupView
> {
  constructor(
    private readonly walls: SeatingWalls,
    private readonly plans: SeatingPlanReader,
  ) {}

  async execute({
    subject: ref,
    staffUserId,
  }: GetSeatingPlanQuery): Promise<SeatingPlanLookupView> {
    const { subject, application } = await this.walls.subject(ref, staffUserId);
    const plan = await this.plans.find(ref, () => application.liveBookings(ref.id));
    return {
      label: subject.label,
      place: subject.place,
      categories: subject.categories,
      plan: plan === null ? null : planView(plan, subject),
    };
  }
}
