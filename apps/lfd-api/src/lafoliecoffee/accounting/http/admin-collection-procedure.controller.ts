import {
  sendInvoiceNoticesPayloadSchema,
  type BlockedRevenueView,
  type ClosureInvoicesTableView,
  type CollectionProcedureView,
  type SendInvoiceNoticesPayload,
} from "@lfd/backoffice-contracts";
import { Body, Controller, Get, HttpCode, HttpStatus, Post, Query } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../platform/auth/staff.decorator.js";
import { IntentKey } from "../../../platform/shared/http/intent-key.decorator.js";
import { ZodBody } from "../../../platform/shared/http/zod-body.pipe.js";
import { RequestClosureInvoiceNoticesCommand } from "../application/commands/request-closure-invoice-notices.command.js";
import {
  GetBlockedRevenueQuery,
  GetClosureInvoicesTableQuery,
  GetCollectionProcedureQuery,
} from "../application/queries/collection-procedure-queries.js";
import { parseProcedureId } from "../domain/services/collection-procedure-id.js";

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
  read(
    @Query("legalEntityId") legalEntityId: string | undefined,
    @Query("procedureId") procedureId: string | undefined,
    @Query("batchId") batchId: string | undefined,
  ): Promise<CollectionProcedureView> {
    const address =
      procedureId === undefined || procedureId === ""
        ? { legalEntityId: legalEntityId ?? "", closureDay: null }
        : parseProcedureId(procedureId);
    return this.queries.execute<GetCollectionProcedureQuery, CollectionProcedureView>(
      new GetCollectionProcedureQuery(
        address.legalEntityId,
        batchId === undefined || batchId === "" ? null : batchId,
        address.closureDay,
      ),
    );
  }

  /** L'argent bloqué de l'entité, par raison ; 404 si elle n'existe pas. */
  @Get("blocked-revenue")
  blockedRevenue(
    @Query("legalEntityId") legalEntityId: string | undefined,
  ): Promise<BlockedRevenueView> {
    return this.queries.execute<GetBlockedRevenueQuery, BlockedRevenueView>(
      new GetBlockedRevenueQuery(legalEntityId ?? ""),
    );
  }

  /**
   * Les factures d'une clôture, une ligne par facture (§ 13) : émises et à
   * venir. `periodClosesAt` est l'instant ISO de la clôture ; 409 s'il n'en
   * est pas une, 404 si l'entité n'existe pas.
   */
  @Get("invoices-table")
  invoicesTable(
    @Query("legalEntityId") legalEntityId: string | undefined,
    @Query("periodClosesAt") periodClosesAt: string | undefined,
  ): Promise<ClosureInvoicesTableView> {
    return this.queries.execute<GetClosureInvoicesTableQuery, ClosureInvoicesTableView>(
      new GetClosureInvoicesTableQuery(legalEntityId ?? "", periodClosesAt ?? ""),
    );
  }
}
