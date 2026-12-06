import type { NewAccountsReadinessView } from "@lfd/backoffice-contracts";
import { Controller, Get } from "@nestjs/common";
import { QueryBus } from "@nestjs/cqrs";

import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import { GetNewAccountsReadinessQuery } from "../application/queries/get-new-accounts-readiness.query.js";

/**
 * La Synthèse du jour, côté fiches : les comptes entrés aujourd'hui et ce qui
 * leur manque pour commander demain. Même ressource que le Suivi commercial.
 */
@Controller("admin/daily-summary")
@AdminSurface("b2b_growth")
export class AdminNewAccountsController {
  constructor(private readonly queries: QueryBus) {}

  @Get("new-accounts")
  newAccounts(): Promise<NewAccountsReadinessView> {
    return this.queries.execute<GetNewAccountsReadinessQuery, NewAccountsReadinessView>(
      new GetNewAccountsReadinessQuery(),
    );
  }
}
