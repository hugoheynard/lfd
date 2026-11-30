import {
  saveSubstitutionDraftPayloadSchema,
  type SaveSubstitutionDraftPayload,
  type SubstitutionDraftResponse,
  type SubstitutionDraftSavedView,
} from "@lfd/contracts";
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Put } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import {
  AdminSurface,
  RequirePermission,
} from "../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../platform/auth/staff.decorator.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import { ZodBody } from "../../../../platform/shared/http/zod-body.pipe.js";
import { AbandonSubstitutionDraftCommand } from "../application/commands/abandon-substitution-draft.command.js";
import { SaveSubstitutionDraftCommand } from "../application/commands/save-substitution-draft.command.js";
import { GetSubstitutionDraftQuery } from "../application/queries/get-substitution-draft.query.js";

/**
 * Surface du **brouillon d'« Un article remplacé »**
 * (`documentation/comptabilite/facturation/plan-prix-du-remplacement.md`,
 * § 6.4) : la saisie en cours, partagée par l'équipe. Lire et écrire
 * demandent `b2b_accounting_adjustments:write` — celui de proposer : lire
 * seul ne sert à rien.
 */
@Controller("admin/accounting/adjustments")
@AdminSurface("b2b_accounting_adjustments")
export class AdminSubstitutionDraftController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  /**
   * Le brouillon vivant de la commande — ouvert, sur une commande pas encore
   * engagée —, ou `null`. `noteChanged` : le bon remis a changé depuis le
   * début de la saisie.
   */
  @Get("orders/:orderId/substitution/draft")
  @RequirePermission("b2b_accounting_adjustments:write")
  read(@Param("orderId") orderId: string): Promise<SubstitutionDraftResponse> {
    return this.queries.execute<GetSubstitutionDraftQuery, SubstitutionDraftResponse>(
      new GetSubstitutionDraftQuery(orderId),
    );
  }

  /**
   * Remplace la saisie du brouillon, ou l'ouvre (`revision: 0`). Rend la
   * révision à renvoyer. 409 : un collègue a modifié le brouillon (il est à
   * recharger), une commande sans bon remis, ou déjà engagée.
   */
  @Put("orders/:orderId/substitution/draft")
  @HttpCode(HttpStatus.OK)
  @RequirePermission("b2b_accounting_adjustments:write")
  @Idempotent(
    "par nature : la saisie entière remplace la précédente ; rejouée, elle est égale à la révision courante et rien n'est écrit, la révision est rendue",
  )
  save(
    @Param("orderId") orderId: string,
    @StaffUserId() staffUserId: string,
    @Body(new ZodBody(saveSubstitutionDraftPayloadSchema))
    body: SaveSubstitutionDraftPayload,
  ): Promise<SubstitutionDraftSavedView> {
    return this.commands.execute<SaveSubstitutionDraftCommand, SubstitutionDraftSavedView>(
      new SaveSubstitutionDraftCommand(orderId, staffUserId, body.revision, body.payload),
    );
  }

  /** « Abandonner le brouillon ». Aucun brouillon ouvert : rien à faire. */
  @Post("orders/:orderId/substitution/draft/abandon")
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission("b2b_accounting_adjustments:write")
  @Idempotent("par nature : abandonner un brouillon déjà abandonné ne fait rien")
  async abandon(
    @Param("orderId") orderId: string,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<AbandonSubstitutionDraftCommand, void>(
      new AbandonSubstitutionDraftCommand(orderId, staffUserId),
    );
  }
}
