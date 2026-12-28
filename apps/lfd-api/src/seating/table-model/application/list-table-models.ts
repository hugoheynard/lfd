import type { SeatingTableModelView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import type { SeatingRef } from "../../channels/subjects/index.js";
import { SeatingWalls } from "../../shared/application/seating-walls.js";
import { TableModelReader } from "../domain/ports/table-model.reader.js";

export class ListSeatingTableModelsQuery {
  constructor(
    readonly place: SeatingRef,
    readonly staffUserId: string,
  ) {}
}

@QueryHandler(ListSeatingTableModelsQuery)
export class ListSeatingTableModelsHandler implements IQueryHandler<
  ListSeatingTableModelsQuery,
  readonly SeatingTableModelView[]
> {
  constructor(
    private readonly walls: SeatingWalls,
    private readonly models: TableModelReader,
  ) {}

  async execute({
    place,
    staffUserId,
  }: ListSeatingTableModelsQuery): Promise<readonly SeatingTableModelView[]> {
    await this.walls.assertPlace(place, staffUserId);
    return (await this.models.inPlace(place)).map(({ archivedAt, ...model }) => ({
      ...model,
      archived: archivedAt !== null,
    }));
  }
}
