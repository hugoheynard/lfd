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
import { ListRefundWishesQuery } from "../application/list-refund-wishes.js";
import type {
  FolieEventRefundWishView,
  FolieEventRefundTotalView,
} from "../application/refund.views.js";
import { ValidateRefundWishesCommand } from "../application/validate-refund-wishes.js";
import { TotalRefundWishesQuery } from "../application/total-refund-wishes.js";
import {
  refundWishesTotalQuerySchema,
  type RefundWishesTotalFilters,
  validateRefundWishesSchema,
  type ValidateRefundWishesBody,
} from "./refund-payloads.js";

/**
 * **Les demandes de remboursement des acheteurs** (`plan-e5.md`, § 12.5), sous
 * `/folie-event/admin` et le droit `folie_event_refunds` : la liste d'un
 * événement, et leur validation en lot, une clé d'intention par clic.
 */
@Controller("admin")
@AdminSurface("folie_event_refunds")
@UseInterceptors(TicketingKeysMissingInterceptor)
export class AdminRefundWishesController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  @Get("events/:id/refund-wishes")
  @AgentRead(
    "Les demandes de remboursement en attente des acheteurs d'un événement de Folie Events, et ce que leur validation en ferait",
  )
  list(
    @Param("id") id: string,
    @StaffUserId() staffUserId: string,
  ): Promise<readonly FolieEventRefundWishView[]> {
    return this.queries.execute<ListRefundWishesQuery, readonly FolieEventRefundWishView[]>(
      new ListRefundWishesQuery(id, staffUserId),
    );
  }

  @Get("events/:id/refund-wishes/total")
  @AgentRead(
    "Ce qu'un lot de demandes de remboursement de Folie Events rendrait s'il était validé maintenant, en centimes",
  )
  total(
    @Param("id") id: string,
    @Query(new ZodQuery(refundWishesTotalQuerySchema)) filters: RefundWishesTotalFilters,
    @StaffUserId() staffUserId: string,
  ): Promise<FolieEventRefundTotalView> {
    return this.queries.execute<TotalRefundWishesQuery, FolieEventRefundTotalView>(
      new TotalRefundWishesQuery(id, filters.wishIds, staffUserId),
    );
  }

  /** Les demandes d'un événement, toutes ensemble ou aucune. */
  @Post("refund-wishes/validate")
  @HttpCode(HttpStatus.NO_CONTENT)
  async validate(
    @Body(new ZodBody(validateRefundWishesSchema)) body: ValidateRefundWishesBody,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<void> {
    await this.commands.execute<ValidateRefundWishesCommand, void>(
      new ValidateRefundWishesCommand(body.wishIds, staffUserId, intentKey),
    );
  }
}
