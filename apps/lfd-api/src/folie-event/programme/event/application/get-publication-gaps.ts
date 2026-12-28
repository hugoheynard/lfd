import type { FolieEventPublicationGapsView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { CompanyScopes } from "../../access/domain/ports/company-scopes.js";
import { Event } from "../domain/entities/event.js";
import { EventNotFoundError } from "../domain/errors/event-errors.js";
import { EventReader } from "../domain/ports/event.reader.js";
import { PublicationChecks } from "./publication-checks.js";

export class GetPublicationGapsQuery {
  constructor(
    readonly id: string,
    readonly staffUserId: string,
  ) {}
}

/**
 * **Ce qui manque pour publier** (`plan-e4.md`, § 14.1), par la règle même de
 * la publication, sans rien verrouiller ni écrire : l'équipe règle la vente
 * sans découvrir au dernier clic que sa société ne peut pas facturer.
 */
@QueryHandler(GetPublicationGapsQuery)
export class GetPublicationGapsHandler implements IQueryHandler<
  GetPublicationGapsQuery,
  FolieEventPublicationGapsView
> {
  constructor(
    private readonly scopes: CompanyScopes,
    private readonly reader: EventReader,
    private readonly checks: PublicationChecks,
  ) {}

  /** @throws {EventNotFoundError} inconnu, ou d'une société que la personne ne gère pas. */
  async execute(query: GetPublicationGapsQuery): Promise<FolieEventPublicationGapsView> {
    const scope = await this.scopes.of(query.staffUserId);
    const record = await this.reader.one(query.id, scope);
    if (record === null) {
      throw new EventNotFoundError();
    }
    const event = Event.rehydrate(record.event);
    const conditionsOf = await this.checks.for([event], scope);
    return { missing: event.publicationGaps(conditionsOf(event)) };
  }
}
