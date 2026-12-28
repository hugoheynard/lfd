import type { SeatingServiceSheetView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { Clock } from "../../../platform/time/clock.js";
import type { SeatingRef } from "../../channels/subjects/index.js";
import { SeatingPlanNotOpenError } from "../../plan/domain/errors/plan-errors.js";
import { SeatingPlanReader } from "../../plan/domain/ports/seating-plan.reader.js";
import { SeatingWalls } from "../../shared/application/seating-walls.js";
import { ServiceDataReader } from "../domain/ports/service-data.reader.js";
import { serviceSheetView } from "./service-sheet-view.js";

export class GetServiceSheetQuery {
  constructor(
    readonly subject: SeatingRef,
    readonly staffUserId: string,
    /** Le droit `seating_allergies:read`, résolu par le garde — jamais une valeur du client. */
    readonly canReadAllergies: boolean,
  ) {}
}

/** La fiche de service. Sans le droit, les allergies ne sont même pas lues en base. */
@QueryHandler(GetServiceSheetQuery)
export class GetServiceSheetHandler implements IQueryHandler<
  GetServiceSheetQuery,
  SeatingServiceSheetView
> {
  constructor(
    private readonly walls: SeatingWalls,
    private readonly plans: SeatingPlanReader,
    private readonly data: ServiceDataReader,
    private readonly clock: Clock,
  ) {}

  /** @throws {SeatingPlanNotOpenError} la soirée n'a pas de plan : il n'y a pas de table à décrire. */
  async execute({
    subject: ref,
    staffUserId,
    canReadAllergies,
  }: GetServiceSheetQuery): Promise<SeatingServiceSheetView> {
    const { subject, application } = await this.walls.subject(ref, staffUserId);
    const plan = await this.plans.find(ref, () => application.liveBookings(ref.id));
    if (plan === null) {
      throw new SeatingPlanNotOpenError();
    }
    const celebrations = await this.data.celebrationsOf(ref);
    const allergies = canReadAllergies ? await this.data.allergiesOf(ref) : null;
    return serviceSheetView(
      { label: subject.label, plan, celebrations, allergies },
      this.clock.now(),
    );
  }
}
