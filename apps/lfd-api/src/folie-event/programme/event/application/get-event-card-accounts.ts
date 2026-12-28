import type { FolieEventCardAccountsView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { PaymentMethodsOfEntity } from "../../../../payment/channels/requests/index.js";
import { CompanyScopes } from "../../access/domain/ports/company-scopes.js";
import { EventNotFoundError } from "../domain/errors/event-errors.js";
import { EventReader } from "../domain/ports/event.reader.js";
import { cardAccountsReady } from "./publication-checks.js";

export class GetEventCardAccountsQuery {
  constructor(
    readonly id: string,
    readonly staffUserId: string,
  ) {}
}

/**
 * **Les comptes de carte que l'événement peut choisir** (`plan-e4.md`,
 * § 14.1) : ceux de sa société, prêts, par la lecture même que la publication
 * relit. L'écran ne propose donc jamais un compte que la publication refuserait.
 */
@QueryHandler(GetEventCardAccountsQuery)
export class GetEventCardAccountsHandler implements IQueryHandler<
  GetEventCardAccountsQuery,
  FolieEventCardAccountsView
> {
  constructor(
    private readonly scopes: CompanyScopes,
    private readonly reader: EventReader,
    private readonly methods: PaymentMethodsOfEntity,
  ) {}

  /** @throws {EventNotFoundError} inconnu, ou d'une société que la personne ne gère pas. */
  async execute(query: GetEventCardAccountsQuery): Promise<FolieEventCardAccountsView> {
    const record = await this.reader.one(query.id, await this.scopes.of(query.staffUserId));
    if (record === null) {
      throw new EventNotFoundError();
    }
    return { accounts: await cardAccountsReady(this.methods, record.event.legalEntityId) };
  }
}
