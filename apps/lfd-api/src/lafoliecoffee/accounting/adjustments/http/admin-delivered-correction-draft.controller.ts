import { type AdjustmentDraftResponse, type AdjustmentDraftSavedView } from "@lfd/contracts";
import {
  saveDeliveredCorrectionDraftPayloadSchema,
  type DeliveredCorrectionDraftPayload,
  type SaveDeliveredCorrectionDraftPayload,
} from "@lfd/backoffice-contracts";
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Put } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import {
  AdminSurface,
  RequirePermission,
} from "../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../platform/auth/staff.decorator.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import { ZodBody } from "../../../../platform/shared/http/zod-body.pipe.js";
import { AbandonAdjustmentDraftCommand } from "../application/commands/abandon-adjustment-draft.command.js";
import { SaveAdjustmentDraftCommand } from "../application/commands/save-adjustment-draft.command.js";
import { GetAdjustmentDraftQuery } from "../application/queries/get-adjustment-draft.query.js";
import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";

/** Le geste de ce brouillon, au CHECK de la table. */
const GESTURE = "delivered_correction";

/**
 * Surface du **brouillon de « Corriger le livré »**
 * (`documentation/comptabilite/facturation/le-pointage-et-les-rattrapages.md`) :
 * la saisie en cours, en écarts au bon remis, partagée par l'équipe. Lire et
 * écrire demandent `b2b_accounting_adjustments:write` — celui de proposer :
 * lire seul ne sert à rien. Le contrôleur lit la forme du corps par le
 * schéma souple du geste ; les commandes sont celles de tous les brouillons.
 */
@Controller("admin/accounting/adjustments")
@AdminSurface("b2b_accounting_adjustments")
export class AdminDeliveredCorrectionDraftController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  /**
   * Le brouillon vivant de la commande — ouvert, sur une commande pas encore
   * engagée —, ou `null`. `noteChanged` : le bon remis a changé depuis le
   * début de la saisie, les écarts sont à rejouer sur le bon d'aujourd'hui.
   */
  @Get("orders/:orderId/delivered-correction/draft")
  @AgentRead("La saisie en cours d'une correction des quantités livrées d'une commande")
  @RequirePermission("b2b_accounting_adjustments:write")
  read(
    @Param("orderId") orderId: string,
  ): Promise<AdjustmentDraftResponse<DeliveredCorrectionDraftPayload>> {
    return this.queries.execute<
      GetAdjustmentDraftQuery,
      AdjustmentDraftResponse<DeliveredCorrectionDraftPayload>
    >(new GetAdjustmentDraftQuery(GESTURE, orderId));
  }

  /**
   * Remplace la saisie du brouillon, ou l'ouvre (`revision: 0`). Rend la
   * révision à renvoyer. 400 : un corps mal formé. 409 : un collègue a
   * modifié le brouillon (il est à recharger), une commande sans bon remis,
   * ou déjà engagée.
   */
  @Put("orders/:orderId/delivered-correction/draft")
  @HttpCode(HttpStatus.OK)
  @RequirePermission("b2b_accounting_adjustments:write")
  @Idempotent(
    "par nature : la saisie entière remplace la précédente ; rejouée, elle est égale à la révision courante et rien n'est écrit, la révision est rendue",
  )
  save(
    @Param("orderId") orderId: string,
    @StaffUserId() staffUserId: string,
    @Body(new ZodBody(saveDeliveredCorrectionDraftPayloadSchema))
    body: SaveDeliveredCorrectionDraftPayload,
  ): Promise<AdjustmentDraftSavedView> {
    return this.commands.execute<SaveAdjustmentDraftCommand, AdjustmentDraftSavedView>(
      new SaveAdjustmentDraftCommand(GESTURE, orderId, staffUserId, body.revision, body.payload),
    );
  }

  /** « Abandonner le brouillon » — « Repartir du bon ». Aucun brouillon ouvert : rien à faire. */
  @Post("orders/:orderId/delivered-correction/draft/abandon")
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission("b2b_accounting_adjustments:write")
  @Idempotent("par nature : abandonner un brouillon déjà abandonné ne fait rien")
  async abandon(
    @Param("orderId") orderId: string,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<AbandonAdjustmentDraftCommand, void>(
      new AbandonAdjustmentDraftCommand(GESTURE, orderId, staffUserId),
    );
  }
}
