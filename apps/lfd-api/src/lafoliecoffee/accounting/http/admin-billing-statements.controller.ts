import type { BillingStatementView } from "@lfd/backoffice-contracts";
import { Controller, Get, Param } from "@nestjs/common";
import { QueryBus } from "@nestjs/cqrs";

import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import { GetBillingStatementQuery } from "../application/queries/billing-statement-queries.js";
import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";

/**
 * Surface **staff** des arrêtés de facturation (plan
 * `le-prelevement-suit-la-facture.md`). Lecture seule, sous
 * `b2b_accounting:read` : l'arrêté s'écrit et s'annule avec son lot, jamais ici.
 * `404` pour un arrêté inconnu.
 */
@Controller("admin/accounting/billing-statements")
@AdminSurface("b2b_accounting")
export class AdminBillingStatementsController {
  constructor(private readonly queries: QueryBus) {}

  @Get(":statementId")
  @AgentRead("Un arrêté de facturation, tel qu'il a été figé avec son lot")
  statement(@Param("statementId") statementId: string): Promise<BillingStatementView> {
    return this.queries.execute<GetBillingStatementQuery, BillingStatementView>(
      new GetBillingStatementQuery(statementId),
    );
  }
}
