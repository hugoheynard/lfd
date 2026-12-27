import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  UseInterceptors,
} from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";
import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../platform/auth/staff.decorator.js";
import { IntentKey } from "../../../../platform/shared/http/intent-key.decorator.js";
import { ZodBody, ZodQuery } from "../../../../platform/shared/http/zod-body.pipe.js";
import { TicketingKeysMissingInterceptor } from "../../keys/http/keys-missing.interceptor.js";
import { PreviewRefundQuery } from "../application/preview-refund.js";
import { RefundPurchaseCommand } from "../application/refund-purchase.js";
import type {
  FolieEventRefundPreviewView,
  FolieEventRefundTotalView,
} from "../application/refund.views.js";
import { TotalRefundQuery } from "../application/total-refund.js";
import {
  refundTotalQuerySchema,
  type RefundTotalFilters,
  refundPurchaseSchema,
  type RefundPurchaseBody,
} from "./refund-payloads.js";

/**
 * **Rembourser** (`plan-e5.md`, § 6.2 et § 7), sous `/folie-event/admin` : le
 * droit à part `folie_event_refunds` — l'argent ne part que par lui —, une clé
 * d'intention par clic, et le mur entre sociétés : une commande d'une autre
 * société répond 404.
 */
@Controller("admin")
@AdminSurface("folie_event_refunds")
@UseInterceptors(TicketingKeysMissingInterceptor)
export class AdminPurchaseRefundsController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  /** Avant de valider : les billets, leur prix payé, ce qui les retient, le compte qui a encaissé. */
  @Get("purchases/:id/refund-preview")
  @AgentRead(
    "L'aperçu du remboursement d'une commande de Folie Events : ses billets, leur prix payé, ceux qui ne se rendent plus et le compte qui a encaissé",
  )
  preview(
    @Param("id") id: string,
    @StaffUserId() staffUserId: string,
  ): Promise<FolieEventRefundPreviewView> {
    return this.queries.execute<PreviewRefundQuery, FolieEventRefundPreviewView>(
      new PreviewRefundQuery(id, staffUserId),
    );
  }

  @Get("purchases/:id/refund-total")
  @AgentRead("Ce que des billets choisis d'une commande de Folie Events rendraient, en centimes")
  total(
    @Param("id") id: string,
    @Query(new ZodQuery(refundTotalQuerySchema)) filters: RefundTotalFilters,
    @StaffUserId() staffUserId: string,
  ): Promise<FolieEventRefundTotalView> {
    return this.queries.execute<TotalRefundQuery, FolieEventRefundTotalView>(
      new TotalRefundQuery(id, filters.ticketIds, staffUserId),
    );
  }

  /** Des billets d'une commande payée, ou une commande payée sans place, entière. */
  @Post("purchases/:id/refunds")
  @HttpCode(HttpStatus.NO_CONTENT)
  async refund(
    @Param("id") id: string,
    @Body(new ZodBody(refundPurchaseSchema)) body: RefundPurchaseBody,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<void> {
    await this.commands.execute<RefundPurchaseCommand, void>(
      new RefundPurchaseCommand(id, body.ticketIds, staffUserId, intentKey),
    );
  }
}
