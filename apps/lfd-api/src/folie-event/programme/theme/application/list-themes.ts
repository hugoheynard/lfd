import type { FolieEventThemeView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { CompanyScopes } from "../../access/domain/ports/company-scopes.js";
import { ThemeReader, type ThemeFilters } from "../domain/ports/theme.reader.js";

export class ListThemesQuery {
  constructor(
    readonly filters: ThemeFilters,
    readonly staffUserId: string,
  ) {}
}

@QueryHandler(ListThemesQuery)
export class ListThemesHandler implements IQueryHandler<
  ListThemesQuery,
  readonly FolieEventThemeView[]
> {
  constructor(
    private readonly scopes: CompanyScopes,
    private readonly reader: ThemeReader,
  ) {}

  async execute(query: ListThemesQuery): Promise<readonly FolieEventThemeView[]> {
    return this.reader.list(query.filters, await this.scopes.of(query.staffUserId));
  }
}
