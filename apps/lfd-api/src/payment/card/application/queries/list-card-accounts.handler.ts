import type { CardAccountView } from "@lfd/backoffice-contracts";
import { type IQueryHandler, QueryHandler } from "@nestjs/cqrs";

import { CARD_ACCOUNTS } from "../../../../platform/config/card-accounts.js";
import { CardProviders } from "../../domain/ports/card-providers.js";
import { EntityCardAccountsReader } from "../../domain/ports/entity-card-accounts.reader.js";
import { ListCardAccountsQuery } from "./list-card-accounts.query.js";

/**
 * **Les comptes de carte du registre**, dans son ordre : prêts ou non, et les
 * sociétés pour lesquelles chacun encaisse. Un compte sans clés se montre
 * aussi : on le rattache avant de le configurer.
 */
@QueryHandler(ListCardAccountsQuery)
export class ListCardAccountsHandler implements IQueryHandler<
  ListCardAccountsQuery,
  readonly CardAccountView[]
> {
  constructor(
    private readonly linked: EntityCardAccountsReader,
    private readonly providers: CardProviders,
  ) {}

  async execute(): Promise<readonly CardAccountView[]> {
    const ready = new Set(this.providers.accounts().map(({ name }) => name));
    const links = await this.linked.links();
    return CARD_ACCOUNTS.map(({ name }) => ({
      account: name,
      ready: ready.has(name),
      entities: links
        .filter(({ account }) => account === name)
        .map(({ legalEntityId, linkedAt }) => ({
          legalEntityId,
          linkedAt: linkedAt.toISOString(),
        })),
    }));
  }
}
