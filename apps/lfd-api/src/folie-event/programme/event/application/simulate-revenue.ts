import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { Clock } from "../../../../platform/time/clock.js";
import { CompanyScopes } from "../../access/domain/ports/company-scopes.js";
import { EventNotFoundError } from "../domain/errors/event-errors.js";
import { EventReader } from "../domain/ports/event.reader.js";
import { simulateRevenue } from "../domain/services/revenue-simulation.js";
import type { FolieEventRevenueSimulationView } from "./revenue-simulation.views.js";

export class SimulateRevenueQuery {
  constructor(
    readonly id: string,
    readonly staffUserId: string,
  ) {}
}

/**
 * **La recette si tout se vend** (`plan-e4.md`, § 5.5), à l'instant de la
 * lecture ; n'écrit rien. Hors des sociétés de la personne, l'événement répond
 * comme s'il n'existait pas.
 */
@QueryHandler(SimulateRevenueQuery)
export class SimulateRevenueHandler implements IQueryHandler<
  SimulateRevenueQuery,
  FolieEventRevenueSimulationView
> {
  constructor(
    private readonly scopes: CompanyScopes,
    private readonly reader: EventReader,
    private readonly clock: Clock,
  ) {}

  /** @throws {EventNotFoundError} inconnu, ou d'une société que la personne ne gère pas. */
  async execute(query: SimulateRevenueQuery): Promise<FolieEventRevenueSimulationView> {
    const record = await this.reader.one(query.id, await this.scopes.of(query.staffUserId));
    if (record === null) {
      throw new EventNotFoundError();
    }
    const now = this.clock.now();
    const types = simulateRevenue(record.event, now);
    return {
      at: now.toISOString(),
      revenueCents: types.reduce((sum, type) => sum + type.revenueCents, 0),
      ticketTypes: types.map(({ ticketTypeId, vatRate, slices, ...type }) => ({
        id: ticketTypeId,
        ...type,
        vatRatePercent: vatRate?.percent ?? null,
        slices: slices.map(({ count, priceCents, rule }) => ({ count, priceCents, rule })),
      })),
    };
  }
}
