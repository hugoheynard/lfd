import type { FolieEventFunnelView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { CompanyWalls, OfferQuotas } from "../../../programme/channels/index.js";
import { FunnelEventNotFoundError } from "../domain/funnel-errors.js";
import { FUNNEL_STEPS } from "../domain/funnel-step.js";
import { FunnelReader } from "../domain/ports/funnel.reader.js";

export class GetEventFunnelQuery {
  constructor(
    readonly eventId: string,
    readonly staffUserId: string,
  ) {}
}

/**
 * **Le parcours d'achat d'un événement** (`plan-e4.md`, § 5.7) : combien ont
 * vu, choisi, gardé, payé, laissé échoir ou vu leur paiement refusé. Le mur
 * entre sociétés est celui du programme : l'événement se cherche dans les
 * sociétés de la personne, le parcours se lit dans la sienne.
 */
@QueryHandler(GetEventFunnelQuery)
export class GetEventFunnelHandler implements IQueryHandler<
  GetEventFunnelQuery,
  FolieEventFunnelView
> {
  constructor(
    private readonly scopes: CompanyWalls,
    private readonly events: OfferQuotas,
    private readonly funnel: FunnelReader,
  ) {}

  /** @throws {FunnelEventNotFoundError} l'événement n'existe pas, ou est hors du mur. */
  async execute({ eventId, staffUserId }: GetEventFunnelQuery): Promise<FolieEventFunnelView> {
    const scope = await this.scopes.of(staffUserId);
    const event = await this.events.of(eventId, scope.legalEntityIds);
    if (event === null) {
      throw new FunnelEventNotFoundError();
    }
    const counts = await this.funnel.ofEvent(event.eventId, event.legalEntityId);
    const totals = FUNNEL_STEPS.map((step) => ({
      step,
      count: counts.reduce((sum, row) => (row.step === step ? sum + row.count : sum), 0),
    }));
    return { totals, counts };
  }
}
