import {
  previewDeliveredCorrectionPayloadSchema,
  proposeDeliveredCorrectionPayloadSchema,
  type AdjustmentProposalOutcomeView,
  type DeliveredCorrectionPreviewView,
  type PreviewDeliveredCorrectionPayload,
  type ProposeDeliveredCorrectionPayload,
} from "@lfd/contracts";
import { Body, Controller, HttpCode, HttpStatus, Param, Post } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import {
  AdminSurface,
  RequirePermission,
} from "../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../platform/auth/staff.decorator.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import { IntentKey } from "../../../../platform/shared/http/intent-key.decorator.js";
import { ZodBody } from "../../../../platform/shared/http/zod-body.pipe.js";
import type { ProposalOutcome } from "../application/services/proposal-outcomes.js";
import { ProposeDeliveredCorrectionCommand } from "../application/commands/propose-delivered-correction.command.js";
import { PreviewDeliveredCorrectionQuery } from "../application/queries/preview-delivered-correction.query.js";

/**
 * Surface du **livré corrigé** (`documentation/comptabilite/facturation/le-pointage-et-les-rattrapages.md`), second geste de la validation à deux. Sous
 * `b2b_accounting_adjustments` : l'aperçu demande `:read` (un `POST` qui ne
 * fait que lire), proposer `:write`. Valider passe par la route commune des
 * propositions.
 */
@Controller("admin/accounting/adjustments")
@AdminSurface("b2b_accounting_adjustments")
export class AdminDeliveredCorrectionController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  /**
   * L'aperçu : le bon remis et le bon corrigé ligne à ligne, les deux totaux
   * (`seen`) — ou le refus. Rien n'est écrit. 404 sur une commande inconnue ;
   * 400 sur un livré qui oublie, double ou invente un article, ou dépasse la
   * commande.
   */
  @Post("orders/:orderId/delivered-correction/preview")
  @HttpCode(HttpStatus.OK)
  @RequirePermission("b2b_accounting_adjustments:read")
  @Idempotent("aperçu : le `POST` porte le livré à essayer, la requête n'écrit rien")
  preview(
    @Param("orderId") orderId: string,
    @Body(new ZodBody(previewDeliveredCorrectionPayloadSchema))
    payload: PreviewDeliveredCorrectionPayload,
  ): Promise<DeliveredCorrectionPreviewView> {
    return this.queries.execute<PreviewDeliveredCorrectionQuery, DeliveredCorrectionPreviewView>(
      new PreviewDeliveredCorrectionQuery(orderId, payload.departing),
    );
  }

  /**
   * « Corriger le livré » : propose, avec le `seen` de l'aperçu. Rien n'est
   * corrigé ; la cloche prévient qui valide. Rend l'id de la proposition, et `applied` : validation à quatre yeux éteinte, elle est aussitôt validée par son auteur. Une
   * fois par intention (`Idempotency-Key`). Depuis un brouillon (`draft`), il
   * passe « proposé » avec elle. 409 qui nomme l'empêchement (le refus de
   * l'aperçu, un bon qui a changé depuis l'aperçu, une proposition qui attend
   * déjà, un brouillon modifié ou proposé entre-temps, ou d'un autre geste).
   */
  @Post("orders/:orderId/delivered-correction/proposal")
  @HttpCode(HttpStatus.CREATED)
  propose(
    @Param("orderId") orderId: string,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
    @Body(new ZodBody(proposeDeliveredCorrectionPayloadSchema))
    payload: ProposeDeliveredCorrectionPayload,
  ): Promise<AdjustmentProposalOutcomeView> {
    return this.commands.execute<ProposeDeliveredCorrectionCommand, ProposalOutcome>(
      new ProposeDeliveredCorrectionCommand(
        orderId,
        staffUserId,
        intentKey,
        payload.departing,
        payload.reasonCode,
        payload.reason,
        payload.seen,
        payload.draft ?? null,
      ),
    );
  }
}
