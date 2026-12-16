import {
  oneOffBuyersQuerySchema,
  type OneOffBuyersQuery,
  type OneOffBuyersView,
} from "@lfd/backoffice-contracts";
import { Controller, Get, Query } from "@nestjs/common";
import { QueryBus } from "@nestjs/cqrs";

import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { ZodQuery } from "../../../../platform/shared/http/zod-body.pipe.js";
import { SearchOneOffBuyersQuery } from "../application/queries/search-one-off-buyers.query.js";
import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";

/**
 * Les acheteurs ponctuels déjà saisis (`plan-facture-libre.md`, § 2.3),
 * pour en reprendre l'identité dans une saisie de facture libre.
 */
@Controller("admin/accounting/one-off-buyers")
@AdminSurface("manual_invoices")
export class AdminOneOffBuyersController {
  constructor(private readonly queries: QueryBus) {}

  /** Par un morceau du nom (`q`), dans une société si elle est donnée. */
  @Get()
  @AgentRead("Les acheteurs ponctuels déjà facturés, cherchés par leur nom")
  search(
    @Query(new ZodQuery(oneOffBuyersQuerySchema)) query: OneOffBuyersQuery,
  ): Promise<OneOffBuyersView> {
    return this.queries.execute<SearchOneOffBuyersQuery, OneOffBuyersView>(
      new SearchOneOffBuyersQuery(query.q, query.legalEntityId),
    );
  }
}
