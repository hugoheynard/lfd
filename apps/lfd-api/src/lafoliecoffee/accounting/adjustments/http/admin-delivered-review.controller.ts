import {
  previewDeliveredReviewPayloadSchema,
  proposeDeliveredReviewPayloadSchema,
  type AdjustmentProposalOutcomeView,
  type DeliveredReviewPreviewView,
  type DeliveredReviewStateView,
  type PreviewDeliveredReviewPayload,
  type ProposeDeliveredReviewPayload,
} from "@lfd/contracts";
import { hasStaffPermission, type StaffPermission } from "@lfd/backoffice-contracts";
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import {
  AdminSurface,
  RequirePermission,
} from "../../../../platform/auth/admin-surface.decorator.js";
import { StaffPermissions, StaffUserId } from "../../../../platform/auth/staff.decorator.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import { IntentKey } from "../../../../platform/shared/http/intent-key.decorator.js";
import { ZodBody } from "../../../../platform/shared/http/zod-body.pipe.js";
import { ProposeDeliveredReviewCommand } from "../application/commands/propose-delivered-review.command.js";
import { GetDeliveredReviewStateQuery } from "../application/queries/get-delivered-review-state.query.js";
import { PreviewDeliveredReviewQuery } from "../application/queries/preview-delivered-review.query.js";
import type { ProposalOutcome } from "../application/services/proposal-outcomes.js";
import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";

/**
 * Surface de **« Revoir le bon remis »** (`documentation/comptabilite/facturation/plan-revoir-le-bon-remis.md`,
 * §§ 2.6 à 2.10), le geste qui compose le livré corrigé, les remplacements et
 * les articles en plus. Sous `b2b_accounting_adjustments` : l'aperçu demande
 * `:read` (un `POST` qui ne fait que lire), proposer `:write`. Valider passe
 * par la route commune des propositions.
 */
@Controller("admin/accounting/adjustments")
@AdminSurface("b2b_accounting_adjustments")
export class AdminDeliveredReviewController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  /**
   * Ce sur quoi la revue se rouvre : le livré et les gestes commerciaux en
   * place, et les compléments « geste » encore à ramener. 404 sur une commande
   * inconnue ; 409 sans bon remis.
   */
  @Get("orders/:orderId/delivered-review/state")
  @AgentRead("Le livré et les gestes commerciaux en place, pour revoir le bon remis d'une commande")
  @RequirePermission("b2b_accounting_adjustments:read")
  state(@Param("orderId") orderId: string): Promise<DeliveredReviewStateView> {
    return this.queries.execute<GetDeliveredReviewStateQuery, DeliveredReviewStateView>(
      new GetDeliveredReviewStateQuery(orderId),
    );
  }

  /**
   * L'aperçu : le bon remis avant et après, le complément au prix de la
   * passation, la remise de plafond, ce que le client paie avant et après —
   * ou le refus. Rien n'est écrit. 404 sur une commande inconnue ; 400 sur une
   * saisie qui se contredit.
   */
  @Post("orders/:orderId/delivered-review/preview")
  @HttpCode(HttpStatus.OK)
  @RequirePermission("b2b_accounting_adjustments:read")
  @Idempotent("aperçu : le `POST` porte les écarts à essayer, la requête n'écrit rien")
  preview(
    @Param("orderId") orderId: string,
    @Body(new ZodBody(previewDeliveredReviewPayloadSchema))
    payload: PreviewDeliveredReviewPayload,
  ): Promise<DeliveredReviewPreviewView> {
    return this.queries.execute<PreviewDeliveredReviewQuery, DeliveredReviewPreviewView>(
      new PreviewDeliveredReviewQuery(orderId, payload),
    );
  }

  /**
   * « Revoir le bon remis » : propose, avec le `seen` de l'aperçu. Rend l'id
   * de la proposition, et `applied` : validation à quatre yeux éteinte, elle
   * est aussitôt validée par son auteur. Une fois par intention
   * (`Idempotency-Key`). 409 qui nomme l'empêchement (le refus de l'aperçu,
   * un bon au prix d'origine verrouillé, un bon ou un prix qui ont changé,
   * une proposition qui attend déjà, un brouillon modifié entre-temps). 403 :
   * une revue qui pose, modifie ou retire un geste commercial, sans
   * `b2b_accounting_adjustments_gesture:write`.
   */
  @Post("orders/:orderId/delivered-review/proposal")
  @HttpCode(HttpStatus.CREATED)
  propose(
    @Param("orderId") orderId: string,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
    @Body(new ZodBody(proposeDeliveredReviewPayloadSchema))
    payload: ProposeDeliveredReviewPayload,
    @StaffPermissions() permissions: readonly StaffPermission[],
  ): Promise<AdjustmentProposalOutcomeView> {
    const { reasonCode, reason, seen, draft, takenOverDrafts, ...review } = payload;
    return this.commands.execute<ProposeDeliveredReviewCommand, ProposalOutcome>(
      new ProposeDeliveredReviewCommand(
        orderId,
        staffUserId,
        intentKey,
        review,
        reasonCode,
        reason,
        seen,
        draft ?? null,
        takenOverDrafts,
        hasStaffPermission(permissions, "b2b_accounting_adjustments_gesture:write"),
      ),
    );
  }
}
