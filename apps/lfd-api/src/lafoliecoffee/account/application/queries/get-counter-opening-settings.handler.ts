import type { CounterOpeningSettingsView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { StaffDirectory } from "../../domain/ports/staff-directory.js";
import { CounterOpeningSettingsReader } from "../../domain/ports/counter-opening-settings.reader.js";
import { GetCounterOpeningSettingsQuery } from "./get-counter-opening-settings.query.js";

/** Sert le réglage et son auteur, nommé par l'annuaire d'aujourd'hui. */
@QueryHandler(GetCounterOpeningSettingsQuery)
export class GetCounterOpeningSettingsHandler implements IQueryHandler<
  GetCounterOpeningSettingsQuery,
  CounterOpeningSettingsView
> {
  constructor(
    private readonly settings: CounterOpeningSettingsReader,
    private readonly staff: StaffDirectory,
  ) {}

  async execute(): Promise<CounterOpeningSettingsView> {
    const current = await this.settings.current();
    const author =
      current.updatedByStaffId === null
        ? null
        : await this.staff.identify(current.updatedByStaffId);
    return {
      counterAccountsEnabled: current.counterAccountsEnabled,
      prospectsEnabled: current.prospectsEnabled,
      updatedAt: current.updatedAt?.toISOString() ?? null,
      updatedByStaffId: current.updatedByStaffId,
      updatedByName: author?.name ?? null,
    };
  }
}
