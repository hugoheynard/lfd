import { Body, Controller, Get, Post } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";
import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../platform/auth/staff.decorator.js";
import { IntentKey } from "../../../../platform/shared/http/intent-key.decorator.js";
import { ZodBody } from "../../../../platform/shared/http/zod-body.pipe.js";
import { DraftReplenishmentTransferCommand } from "../application/draft-replenishment-transfer.js";
import {
  GetReplenishmentProposalQuery,
  type ReplenishmentProposalView,
} from "../application/get-replenishment-proposal.js";
import { draftReplenishmentSchema, type DraftReplenishmentBody } from "./replenishment-payloads.js";

/**
 * **Les propositions de réassort** (`plan-stock.md`, § 10.1), par trajet, et le
 * geste qui en met une en brouillon de transfert. Vers l'en-ligne, les lignes
 * vont aux routes d'allocation.
 *
 * Monté sous `/folie-shop` : `/folie-shop/admin/stock/replenishment-proposals`.
 */
@Controller("admin/stock/replenishment-proposals")
@AdminSurface("folie_shop_stock")
export class AdminReplenishmentProposalsController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  @Get()
  @AgentRead(
    "Les transferts proposés pour réassortir les boutiques de la Folie Shop et le stock du web",
  )
  current(): Promise<ReplenishmentProposalView> {
    return this.queries.execute<GetReplenishmentProposalQuery, ReplenishmentProposalView>(
      new GetReplenishmentProposalQuery(),
    );
  }

  /** Rend l'identifiant du brouillon de transfert. */
  @Post("draft")
  async draft(
    @Body(new ZodBody(draftReplenishmentSchema)) body: DraftReplenishmentBody,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<{ readonly id: string }> {
    const id = await this.commands.execute<DraftReplenishmentTransferCommand, string>(
      new DraftReplenishmentTransferCommand(body, staffUserId, intentKey),
    );
    return { id };
  }
}
