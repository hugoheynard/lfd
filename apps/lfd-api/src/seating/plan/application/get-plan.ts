import type { SeatingPlanLookupView, SeatingPlanSourceView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import type { SeatingApplication, SeatingRef } from "../../channels/subjects/index.js";
import { partyRequestViews } from "../../joining/application/party-request-views.js";
import { PartyRequestReader } from "../../joining/domain/ports/party-request.reader.js";
import { celebrationViews } from "../../service/application/celebration-views.js";
import { ServiceDataReader } from "../../service/domain/ports/service-data.reader.js";
import { SeatingWalls } from "../../shared/application/seating-walls.js";
import { SeatingPlanSnapshots } from "../domain/ports/seating-plan-snapshots.js";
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
    private readonly snapshots: SeatingPlanSnapshots,
    private readonly requests: PartyRequestReader,
    private readonly service: ServiceDataReader,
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
      plan:
        plan === null
          ? null
          : planView(plan, subject, {
              requests: partyRequestViews(plan, await this.requests.pending(ref)),
              celebrations: celebrationViews(plan, await this.service.celebrationsOf(ref)),
            }),
      sources: plan === null ? await this.sourcesOf(ref, application) : [],
    };
  }

  /** Parmi les sujets que l'application propose, ceux qui ont un plan. */
  private async sourcesOf(
    ref: SeatingRef,
    application: SeatingApplication,
  ): Promise<readonly SeatingPlanSourceView[]> {
    const sources = await application.sourcesFor(ref.id);
    const counts = await this.snapshots.tableCounts(
      ref.type,
      sources.map(({ id }) => id),
    );
    return sources.flatMap(({ id, label, replacements }) => {
      const tableCount = counts.get(id);
      return tableCount === undefined
        ? []
        : [
            {
              subject: { type: ref.type, id },
              label,
              carriesGuests: replacements !== null,
              tableCount,
            },
          ];
    });
  }
}
