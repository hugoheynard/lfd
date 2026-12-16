import { Body, Controller, Get, Post, Query } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AgentRead } from "../../../../../platform/agent-reads/agent-read.decorator.js";
import { AdminSurface } from "../../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../../platform/auth/staff.decorator.js";
import { IntentKey } from "../../../../../platform/shared/http/intent-key.decorator.js";
import { ZodBody, ZodQuery } from "../../../../../platform/shared/http/zod-body.pipe.js";
import { DraftPurchaseProposalCommand } from "../application/draft-purchase-proposal.js";
import {
  GetPurchaseProposalQuery,
  type PurchaseProposalView,
} from "../application/get-purchase-proposal.js";
import {
  draftProposalSchema,
  proposalQuerySchema,
  type DraftProposalBody,
  type ProposalQuery,
} from "./proposal-payloads.js";

/**
 * **Les propositions de commande fournisseur** (`plan-stock.md`, § 10.3), et le
 * geste qui en met une en brouillon. Des pièces et des cartons, aucun prix.
 *
 * Monté sous `/folie-shop` : `/folie-shop/admin/purchasing/proposals`.
 */
@Controller("admin/purchasing/proposals")
@AdminSurface("folie_shop_purchasing")
export class AdminPurchaseProposalsController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  /** Les permanents, ou les produits d'une saison (`?seasonId=`). */
  @Get()
  @AgentRead(
    "Ce que la Folie Shop devrait commander à ses fournisseurs, et d'où vient chaque quantité",
  )
  current(
    @Query(new ZodQuery(proposalQuerySchema)) query: ProposalQuery,
  ): Promise<PurchaseProposalView> {
    return this.queries.execute<GetPurchaseProposalQuery, PurchaseProposalView>(
      new GetPurchaseProposalQuery(query.seasonId ?? null),
    );
  }

  /** Rend l'identifiant du brouillon de commande. */
  @Post("draft")
  async draft(
    @Body(new ZodBody(draftProposalSchema)) body: DraftProposalBody,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<{ readonly id: string }> {
    const id = await this.commands.execute<DraftPurchaseProposalCommand, string>(
      new DraftPurchaseProposalCommand(body, staffUserId, intentKey),
    );
    return { id };
  }
}
