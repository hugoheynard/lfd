import type { ExternalOrderNumberScopeView } from "@lfd/contracts";
import { type IQueryHandler, QueryHandler } from "@nestjs/cqrs";

import { CompanyNotFoundError } from "../../domain/errors/account-errors.js";
import { ExternalOrderNumberScopeReader } from "../../domain/ports/external-order-number-scope.reader.js";
import { GetExternalOrderNumberScopeQuery } from "./get-external-order-number-scope.query.js";

/**
 * Le réglage pour la carte de la fiche client : la société, et pour un
 * principal chacun de ses sites — `null` quand il n'a jamais été réglé.
 *
 * @throws {CompanyNotFoundError} la société n'existe pas.
 */
@QueryHandler(GetExternalOrderNumberScopeQuery)
export class GetExternalOrderNumberScopeHandler implements IQueryHandler<
  GetExternalOrderNumberScopeQuery,
  ExternalOrderNumberScopeView
> {
  constructor(private readonly scopes: ExternalOrderNumberScopeReader) {}

  async execute(query: GetExternalOrderNumberScopeQuery): Promise<ExternalOrderNumberScopeView> {
    const view = await this.scopes.read(query.companyId);
    if (view === null) {
      throw new CompanyNotFoundError(query.companyId);
    }
    return view;
  }
}
