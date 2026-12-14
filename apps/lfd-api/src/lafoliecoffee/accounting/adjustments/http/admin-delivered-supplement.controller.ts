import {
  previewDeliveredSupplementPayloadSchema,
  proposeDeliveredSupplementPayloadSchema,
  type AdjustmentProposalOutcomeView,
  type DeliveredSupplementPreviewView,
  type PreviewDeliveredSupplementPayload,
  type ProposeDeliveredSupplementPayload,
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
import { ProposeDeliveredSupplementCommand } from "../application/commands/propose-delivered-supplement.command.js";
import { PreviewDeliveredSupplementQuery } from "../application/queries/preview-delivered-supplement.query.js";

/**
 * Surface du **complément constaté après coup** (`documentation/comptabilite/facturation/le-pointage-et-les-rattrapages.md`), troisième geste de la validation à deux. Sous
 * `b2b_accounting_adjustments` : l'aperçu demande `:read` (un `POST` qui ne
 * fait que lire), proposer `:write`. Valider passe par la route commune des
 * propositions.
 */
@Controller("admin/accounting/adjustments")
@AdminSurface("b2b_accounting_adjustments")
export class AdminDeliveredSupplementController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  /**
   * L'aperçu : les lignes au prix de la passation de l'origine, sans frais de
   * port, le jour où le complément sera remis, et les totaux (`seen`) — ou le
   * refus. Rien n'est écrit. 404 sur une commande inconnue ; 400 sur un
   * article dit deux fois, une quantité nulle ou des options.
   */
  @Post("orders/:orderId/supplement/preview")
  @HttpCode(HttpStatus.OK)
  @RequirePermission("b2b_accounting_adjustments:read")
  @Idempotent("aperçu : le `POST` porte les articles à essayer, la requête n'écrit rien")
  preview(
    @Param("orderId") orderId: string,
    @Body(new ZodBody(previewDeliveredSupplementPayloadSchema))
    payload: PreviewDeliveredSupplementPayload,
  ): Promise<DeliveredSupplementPreviewView> {
    return this.queries.execute<PreviewDeliveredSupplementQuery, DeliveredSupplementPreviewView>(
      new PreviewDeliveredSupplementQuery(orderId, payload.lines),
    );
  }

  /**
   * « Un article en plus » : propose, avec le `seen` de l'aperçu. Rien n'est
   * écrit sur la commande ; la cloche prévient qui valide. Rend l'id de la
   * proposition, et `applied` : validation à quatre yeux
   * éteinte, elle est aussitôt validée par son auteur. Une fois par intention (`Idempotency-Key`). Depuis un
   * brouillon (`draft`), il passe « proposé » avec elle. 400 au-delà de
   * `SUPPLEMENT_DRAFT_LINES_MAX` lignes. 409 qui nomme l'empêchement (le
   * refus de l'aperçu, un prix ou une origine qui ont changé depuis l'aperçu,
   * une proposition qui attend déjà, un brouillon modifié ou proposé
   * entre-temps, ou d'un autre geste).
   */
  @Post("orders/:orderId/supplement/proposal")
  @HttpCode(HttpStatus.CREATED)
  propose(
    @Param("orderId") orderId: string,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
    @Body(new ZodBody(proposeDeliveredSupplementPayloadSchema))
    payload: ProposeDeliveredSupplementPayload,
  ): Promise<AdjustmentProposalOutcomeView> {
    return this.commands.execute<ProposeDeliveredSupplementCommand, ProposalOutcome>(
      new ProposeDeliveredSupplementCommand(
        orderId,
        staffUserId,
        intentKey,
        payload.lines,
        payload.reasonCode,
        payload.reason,
        payload.seen,
        payload.draft ?? null,
      ),
    );
  }
}
