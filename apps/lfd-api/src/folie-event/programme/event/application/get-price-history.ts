import type { FolieEventPriceHistoryView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { CompanyScopes } from "../../access/domain/ports/company-scopes.js";
import { EventNotFoundError } from "../domain/errors/event-errors.js";
import { EventReader } from "../domain/ports/event.reader.js";
import { PriceHistoryFacts } from "../domain/ports/price-history.js";

/** Au-delà, l'écran dit que la suite est au journal d'activité. */
const SHOWN = 100;

export class GetPriceHistoryQuery {
  constructor(
    readonly id: string,
    readonly staffUserId: string,
  ) {}
}

/**
 * **Quel prix, quand et par qui** : les changements de prix d'un événement, du
 * plus récent au plus ancien. Ceux de l'événement récurrent dont il vient y sont,
 * sous leur nom : ils ont pu lui être appliqués.
 */
@QueryHandler(GetPriceHistoryQuery)
export class GetPriceHistoryHandler implements IQueryHandler<
  GetPriceHistoryQuery,
  FolieEventPriceHistoryView
> {
  constructor(
    private readonly scopes: CompanyScopes,
    private readonly reader: EventReader,
    private readonly facts: PriceHistoryFacts,
  ) {}

  /** @throws {EventNotFoundError} inconnu, ou d'une société que la personne ne gère pas. */
  async execute({ id, staffUserId }: GetPriceHistoryQuery): Promise<FolieEventPriceHistoryView> {
    const record = await this.reader.one(id, await this.scopes.of(staffUserId));
    if (record === null) {
      throw new EventNotFoundError();
    }
    const found = await this.facts.of({
      eventId: record.event.id,
      recurringEventId: record.event.origin?.recurringEventId ?? null,
      limit: SHOWN + 1,
    });
    return {
      changes: found.slice(0, SHOWN).map(({ at, ...change }) => ({
        ...change,
        at: at.toISOString(),
      })),
      truncated: found.length > SHOWN,
    };
  }
}
