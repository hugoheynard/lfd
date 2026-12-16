import {
  sendInvoiceNoticesPayloadSchema,
  type BlockedRevenueView,
  type ClosureInvoicesTableView,
  type CollectionProcedureView,
  type SendInvoiceNoticesPayload,
} from "@lfd/backoffice-contracts";
import { Body, Controller, Get, HttpCode, HttpStatus, Post, Query } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";
import { z } from "zod";

import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../platform/auth/staff.decorator.js";
import { IntentKey } from "../../../platform/shared/http/intent-key.decorator.js";
import { ZodBody, ZodQuery } from "../../../platform/shared/http/zod-body.pipe.js";
import { idFilter, instantFilter } from "../../../platform/shared/http/query-filters.js";
import { RequestClosureInvoiceNoticesCommand } from "../application/commands/request-closure-invoice-notices.command.js";
import {
  GetBlockedRevenueQuery,
  GetClosureInvoicesTableQuery,
  GetCollectionProcedureQuery,
} from "../application/queries/collection-procedure-queries.js";
import { parseProcedureId } from "../domain/services/collection-procedure-id.js";
import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";

/** L'une des deux adresses, jamais les deux : ensemble, elles peuvent se contredire. */
const procedureFilters = z
  .strictObject({
    legalEntityId: idFilter.optional(),
    procedureId: idFilter.optional(),
    batchId: idFilter.optional(),
  })
  .refine(
    (filters) => (filters.legalEntityId === undefined) !== (filters.procedureId === undefined),
    {
      error: "`legalEntityId` ou `procedureId` attendu, l'un des deux seulement",
    },
  );
const entityFilters = z.strictObject({ legalEntityId: idFilter });
const closureFilters = z.strictObject({ legalEntityId: idFilter, periodClosesAt: instantFilter });

/**
 * **La procédure de prélèvement** — la lecture d'état de la page du même nom
 * (plan `documentation/comptabilite/prelevement/plan-page-procedure-de-prelevement.md`,
 * S1). Lectures sous `b2b_accounting:read` ; « Envoyer aux clients » (§ 14),
 * le seul geste propre à la page, sous `b2b_accounting:write`, déduit du
 * verbe. Les autres gestes restent sur leurs routes.
 */
@Controller("admin/accounting/collection-procedure")
@AdminSurface("b2b_accounting")
export class AdminCollectionProcedureController {
  constructor(
    private readonly queries: QueryBus,
    private readonly commands: CommandBus,
  ) {}

  /** Envoie les e-mails retenus de la clôture ; 409 nommé si aucun n'attend. */
  @Post("send-invoice-notices")
  @HttpCode(HttpStatus.NO_CONTENT)
  async sendInvoiceNotices(
    @Body(new ZodBody(sendInvoiceNoticesPayloadSchema)) payload: SendInvoiceNoticesPayload,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<void> {
    await this.commands.execute<RequestClosureInvoiceNoticesCommand, void>(
      new RequestClosureInvoiceNoticesCommand(
        payload.legalEntityId,
        payload.periodClosesAt,
        staffUserId,
        intentKey,
      ),
    );
  }

  /**
   * L'état des cinq onglets. `procedureId` (la ligne de la liste, § 11)
   * désigne l'entité et la clôture, sinon `legalEntityId` seule ; `batchId`
   * épingle le lot suivi (404 s'il n'est pas de l'entité).
   */
  @Get()
  @AgentRead("L'état d'une procédure de prélèvement, étape par étape, pour une clôture")
  read(
    @Query(new ZodQuery(procedureFilters)) filters: z.infer<typeof procedureFilters>,
  ): Promise<CollectionProcedureView> {
    const address =
      filters.procedureId === undefined
        ? { legalEntityId: filters.legalEntityId ?? "", closureDay: null }
        : parseProcedureId(filters.procedureId);
    return this.queries.execute<GetCollectionProcedureQuery, CollectionProcedureView>(
      new GetCollectionProcedureQuery(
        address.legalEntityId,
        filters.batchId ?? null,
        address.closureDay,
      ),
    );
  }

  /** L'argent bloqué de l'entité, par raison ; 404 si elle n'existe pas. */
  @Get("blocked-revenue")
  @AgentRead("L'argent bloqué avant prélèvement d'une société émettrice, par raison")
  blockedRevenue(
    @Query(new ZodQuery(entityFilters)) filters: z.infer<typeof entityFilters>,
  ): Promise<BlockedRevenueView> {
    return this.queries.execute<GetBlockedRevenueQuery, BlockedRevenueView>(
      new GetBlockedRevenueQuery(filters.legalEntityId),
    );
  }

  /**
   * Les factures d'une clôture, une ligne par facture (§ 13) : émises et à
   * venir. `periodClosesAt` est l'instant ISO de la clôture ; 409 s'il n'en
   * est pas une, 404 si l'entité n'existe pas.
   */
  @Get("invoices-table")
  @AgentRead("Les factures d'une clôture, émises et à venir, une ligne chacune")
  invoicesTable(
    @Query(new ZodQuery(closureFilters)) filters: z.infer<typeof closureFilters>,
  ): Promise<ClosureInvoicesTableView> {
    return this.queries.execute<GetClosureInvoicesTableQuery, ClosureInvoicesTableView>(
      new GetClosureInvoicesTableQuery(filters.legalEntityId, filters.periodClosesAt),
    );
  }
}
