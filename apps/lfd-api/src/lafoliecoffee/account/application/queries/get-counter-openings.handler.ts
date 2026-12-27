import type { CounterOpeningsView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { CounterOpeningSettingsReader } from "../../domain/ports/counter-opening-settings.reader.js";
import { GetCounterOpeningsQuery } from "./get-counter-openings.query.js";

/** Sert les deux interrupteurs, et eux seuls. */
@QueryHandler(GetCounterOpeningsQuery)
export class GetCounterOpeningsHandler implements IQueryHandler<
  GetCounterOpeningsQuery,
  CounterOpeningsView
> {
  constructor(private readonly settings: CounterOpeningSettingsReader) {}

  async execute(): Promise<CounterOpeningsView> {
    const { counterAccountsEnabled, prospectsEnabled } = await this.settings.current();
    return { counterAccountsEnabled, prospectsEnabled };
  }
}
