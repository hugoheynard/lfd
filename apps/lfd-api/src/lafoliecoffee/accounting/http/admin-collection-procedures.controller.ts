import type { CollectionProcedureListView } from "@lfd/backoffice-contracts";
import { Controller, Get, Query } from "@nestjs/common";
import { QueryBus } from "@nestjs/cqrs";
import { z } from "zod";

import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import { ZodQuery } from "../../../platform/shared/http/zod-body.pipe.js";
import { flagFilter, idFilter } from "../../../platform/shared/http/query-filters.js";
import { ListCollectionProceduresQuery } from "../application/queries/collection-procedure-queries.js";
import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";

const procedureListFilters = z.strictObject({ legalEntityId: idFilter, includeClosed: flagFilter });

/**
 * **La liste des procédures de prélèvement** — l'arrivée de la page (plan
 * `documentation/comptabilite/prelevement/plan-page-procedure-de-prelevement.md`,
 * § 11). Lecture seule, sous `b2b_accounting`.
 */
@Controller("admin/accounting/collection-procedures")
@AdminSurface("b2b_accounting")
export class AdminCollectionProceduresController {
  constructor(private readonly queries: QueryBus) {}

  /** Ouvertes et à venir ; `includeClosed=true` ajoute les closes des trois derniers mois. */
  @Get()
  @AgentRead("Les procédures de prélèvement ouvertes et à venir, et les closes sur demande")
  list(
    @Query(new ZodQuery(procedureListFilters)) filters: z.infer<typeof procedureListFilters>,
  ): Promise<CollectionProcedureListView> {
    return this.queries.execute<ListCollectionProceduresQuery, CollectionProcedureListView>(
      new ListCollectionProceduresQuery(filters.legalEntityId, filters.includeClosed),
    );
  }
}
