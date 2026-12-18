import type { FolieEventThemeView } from "@lfd/backoffice-contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { CompanyScopes } from "../../access/domain/ports/company-scopes.js";
import { ThemeNotFoundError } from "../domain/errors/theme-errors.js";
import { ThemeReader } from "../domain/ports/theme.reader.js";

export class GetThemeQuery {
  constructor(
    readonly id: string,
    readonly staffUserId: string,
  ) {}
}

/** Le thème ; hors de ses sociétés, il répond comme s'il n'existait pas. */
@QueryHandler(GetThemeQuery)
export class GetThemeHandler implements IQueryHandler<GetThemeQuery, FolieEventThemeView> {
  constructor(
    private readonly scopes: CompanyScopes,
    private readonly reader: ThemeReader,
  ) {}

  async execute(query: GetThemeQuery): Promise<FolieEventThemeView> {
    const theme = await this.reader.one(query.id, await this.scopes.of(query.staffUserId));
    if (theme === null) {
      throw new ThemeNotFoundError();
    }
    return theme;
  }
}
