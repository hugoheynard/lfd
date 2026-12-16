import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import type { CountCadenceSnapshot } from "../domain/entities/count-cadence.js";
import { CountCadenceRepository } from "../domain/ports/count-cadence.repository.js";

export class GetCountCadenceQuery {}

@QueryHandler(GetCountCadenceQuery)
export class GetCountCadenceHandler implements IQueryHandler<
  GetCountCadenceQuery,
  CountCadenceSnapshot
> {
  constructor(private readonly cadences: CountCadenceRepository) {}

  async execute(): Promise<CountCadenceSnapshot> {
    const { aMonths, bMonths, cMonths } = (await this.cadences.load()).toPersistence();
    return { aMonths, bMonths, cMonths };
  }
}
