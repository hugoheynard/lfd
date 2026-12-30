import {
  particularOrderDraftPayloadSchema,
  type ParticularOrderDraftPayload,
  type ParticularOrderDraftResponse,
  type ParticularOrderDraftSummaryView,
  type ParticularOrderDraftView,
} from "@lfd/backoffice-contracts";
import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Put } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";
import { AdminSurface, RequirePermission } from "../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../platform/auth/staff.decorator.js";
import { Idempotent } from "../../../platform/shared/http/idempotent.decorator.js";
import { ZodBody } from "../../../platform/shared/http/zod-body.pipe.js";
import { DiscardParticularOrderDraftCommand } from "../application/commands/discard-particular-order-draft.command.js";
import { SaveParticularOrderDraftCommand } from "../application/commands/save-particular-order-draft.command.js";
import { GetParticularOrderDraftQuery } from "../application/queries/get-particular-order-draft.query.js";
import { ListParticularOrderDraftsQuery } from "../application/queries/list-particular-order-drafts.query.js";

/**
 * Les **brouillons de commande des particuliers** — ceux des sociétés sont sous
 * `/admin/order-drafts`. La surface et le droit de la saisie qu'ils
 * interrompent : le comptoir, et `b2b_place_order:write`, lecture comprise.
 * Partagés par l'équipe : un par personne, la dernière écriture gagne.
 */
@Controller("admin/counter/particular-order-drafts")
@AdminSurface("b2b_counter")
export class AdminParticularOrderDraftsController {
  constructor(
    private readonly queries: QueryBus,
    private readonly commands: CommandBus,
  ) {}

  @Get()
  @AgentRead("Les brouillons de commande de particuliers en attente, sans leur contenu")
  @RequirePermission("b2b_place_order:write")
  list(): Promise<readonly ParticularOrderDraftSummaryView[]> {
    return this.queries.execute<
      ListParticularOrderDraftsQuery,
      readonly ParticularOrderDraftSummaryView[]
    >(new ListParticularOrderDraftsQuery());
  }

  /** Le brouillon de cette personne — `{ draft: null }` s'il n'y en a pas. */
  @Get(":buyerUserId")
  @AgentRead("Le brouillon de commande d'un particulier")
  @RequirePermission("b2b_place_order:write")
  async one(@Param("buyerUserId") buyerUserId: string): Promise<ParticularOrderDraftResponse> {
    const draft = await this.queries.execute<
      GetParticularOrderDraftQuery,
      ParticularOrderDraftView | null
    >(new GetParticularOrderDraftQuery(buyerUserId));
    return { draft };
  }

  /** Met la saisie de côté ; l'écran relit ensuite. */
  @Put(":buyerUserId")
  @RequirePermission("b2b_place_order:write")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "pose un brouillon : rejouée, la même requête réécrit le même brouillon de la personne (upsert), sans fait ni effet",
  )
  async save(
    @StaffUserId() staffUserId: string,
    @Param("buyerUserId") buyerUserId: string,
    @Body(new ZodBody(particularOrderDraftPayloadSchema)) payload: ParticularOrderDraftPayload,
  ): Promise<void> {
    await this.commands.execute<SaveParticularOrderDraftCommand, void>(
      new SaveParticularOrderDraftCommand(buyerUserId, staffUserId, payload),
    );
  }

  /** Jette le brouillon — `204` même s'il n'y en avait pas. */
  @Delete(":buyerUserId")
  @RequirePermission("b2b_place_order:write")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "retire le brouillon : rejouée, il n'y en a plus et l'effacement ne touche rien, sans fait ni effet",
  )
  async discard(@Param("buyerUserId") buyerUserId: string): Promise<void> {
    await this.commands.execute<DiscardParticularOrderDraftCommand, void>(
      new DiscardParticularOrderDraftCommand(buyerUserId),
    );
  }
}
