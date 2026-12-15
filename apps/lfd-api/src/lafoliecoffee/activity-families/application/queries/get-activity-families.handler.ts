import type { ActivityFamiliesView } from "@lfd/backoffice-contracts";
import { type IQueryHandler, QueryHandler } from "@nestjs/cqrs";

import { ActivityFamiliesReading } from "../../domain/ports/activity-families.reading.js";
import { GetActivityFamiliesQuery } from "./get-activity-families.query.js";

/** Les familles actives, dans l'ordre de l'écran, sans les deux cases fixes. */
@QueryHandler(GetActivityFamiliesQuery)
export class GetActivityFamiliesHandler implements IQueryHandler<
  GetActivityFamiliesQuery,
  ActivityFamiliesView
> {
  constructor(private readonly reading: ActivityFamiliesReading) {}

  async execute(): Promise<ActivityFamiliesView> {
    const catalog = await this.reading.catalog();
    return { families: catalog.families.map((family) => family.toProps()) };
  }
}
