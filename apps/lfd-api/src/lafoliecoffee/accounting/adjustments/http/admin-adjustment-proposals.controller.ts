import {
  adjustmentProposalsQuerySchema,
  observedCancellationPreviewQuerySchema,
  proposeObservedCancellationPayloadSchema,
  rejectAdjustmentProposalPayloadSchema,
  type AdjustmentProposalApprovalView,
  type AdjustmentProposalsQuery,
  type AdjustmentProposalsView,
  type OrderAdjustmentStateView,
  type AdjustmentProposalOutcomeView,
  type ObservedCancellationPreviewQuery,
  type ObservedCancellationPreviewView,
  type ProposeObservedCancellationPayload,
  type RejectAdjustmentProposalPayload,
} from "@lfd/contracts";
import { hasStaffPermission, type StaffPermission } from "@lfd/backoffice-contracts";
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import {
  AdminSurface,
  RequirePermission,
} from "../../../../platform/auth/admin-surface.decorator.js";
import { StaffPermissions, StaffUserId } from "../../../../platform/auth/staff.decorator.js";
import { IntentKey } from "../../../../platform/shared/http/intent-key.decorator.js";
import { ZodBody, ZodQuery } from "../../../../platform/shared/http/zod-body.pipe.js";
import {
  ApproveProposalCommand,
  type ProposalApproval,
} from "../application/commands/approve-proposal.command.js";
import type { ProposalOutcome } from "../application/services/proposal-outcomes.js";
import { ProposeObservedCancellationCommand } from "../application/commands/propose-observed-cancellation.command.js";
import { RejectProposalCommand } from "../application/commands/reject-proposal.command.js";
import { WithdrawProposalCommand } from "../application/commands/withdraw-proposal.command.js";
import { GetOrderAdjustmentStateQuery } from "../application/queries/get-order-adjustment-state.query.js";
import { ListAdjustmentProposalsQuery } from "../application/queries/list-adjustment-proposals.query.js";
import { PreviewObservedCancellationQuery } from "../application/queries/preview-observed-cancellation.query.js";
import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";

/**
 * Surface de la **validation à deux des rattrapages d'argent**
 * (`documentation/comptabilite/facturation/le-pointage-et-les-rattrapages.md`). Sous `b2b_accounting_adjustments` : `GET` demande
 * `:read`, proposer et retirer `:write` ; valider et refuser demandent
 * `b2b_accounting_adjustments_approval:write`.
 */
@Controller("admin/accounting/adjustments")
@AdminSurface("b2b_accounting_adjustments")
export class AdminAdjustmentProposalsController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  /**
   * L'état des rattrapages d'une commande, pour sa fiche : sa date de
   * réception, son pointage, la proposition qui vit. 404 sur une commande
   * inconnue.
   */
  @Get("orders/:orderId/adjustment-state")
  @AgentRead("L'état des rattrapages d'une commande : réception, pointage et proposition en cours")
  state(
    @StaffUserId() staffUserId: string,
    @Param("orderId") orderId: string,
  ): Promise<OrderAdjustmentStateView> {
    return this.queries.execute<GetOrderAdjustmentStateQuery, OrderAdjustmentStateView>(
      new GetOrderAdjustmentStateQuery(orderId, staffUserId),
    );
  }

  /**
   * L'aperçu d'une annulation constatée : le `seen` à proposer, ce qui sera
   * rendu, et jusqu'où la commande est allée — ou le refus. Rien n'est écrit.
   * 404 sur une commande inconnue ; 400 sur une commande gardée absente d'un
   * doublon, ou donnée hors doublon.
   */
  @Get("orders/:orderId/observed-cancellation/preview")
  @AgentRead("L'aperçu de l'annulation constatée d'une commande : ce qui serait rendu, ou le refus")
  preview(
    @Param("orderId") orderId: string,
    @Query(new ZodQuery<ObservedCancellationPreviewQuery>(observedCancellationPreviewQuerySchema))
    query: ObservedCancellationPreviewQuery,
  ): Promise<ObservedCancellationPreviewView> {
    return this.queries.execute<PreviewObservedCancellationQuery, ObservedCancellationPreviewView>(
      new PreviewObservedCancellationQuery(orderId, query.cause, query.keptOrderId ?? null),
    );
  }

  /**
   * « Constater l'annulation » : propose, avec le `seen` de l'aperçu. Rien
   * n'est annulé ; la cloche prévient qui valide. Rend l'id de la
   * proposition, et `applied` : validation à quatre yeux
   * éteinte, elle est aussitôt validée par son auteur. Une fois par intention (`Idempotency-Key`). 409 qui nomme
   * l'empêchement (le refus de l'aperçu, une commande qui a changé depuis
   * l'aperçu, une proposition qui attend déjà).
   */
  @Post("orders/:orderId/observed-cancellation/proposal")
  @HttpCode(HttpStatus.CREATED)
  propose(
    @Param("orderId") orderId: string,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
    @Body(new ZodBody(proposeObservedCancellationPayloadSchema))
    payload: ProposeObservedCancellationPayload,
  ): Promise<AdjustmentProposalOutcomeView> {
    return this.commands.execute<ProposeObservedCancellationCommand, ProposalOutcome>(
      new ProposeObservedCancellationCommand(
        orderId,
        staffUserId,
        intentKey,
        payload.cause,
        payload.keptOrderId,
        payload.reason,
        payload.notifyCustomer,
        payload.seen,
      ),
    );
  }

  /** « À valider » et « Mes propositions », paginées ; 400 au-delà du plafond. */
  @Get("proposals")
  @AgentRead("Les propositions de rattrapage à valider, et les miennes")
  list(
    @StaffUserId() staffUserId: string,
    @Query(new ZodQuery<AdjustmentProposalsQuery>(adjustmentProposalsQuerySchema))
    query: AdjustmentProposalsQuery,
  ): Promise<AdjustmentProposalsView> {
    return this.queries.execute<ListAdjustmentProposalsQuery, AdjustmentProposalsView>(
      new ListAdjustmentProposalsQuery(
        staffUserId,
        query.status ?? null,
        query.mine === "true",
        query.page,
        query.pageSize,
        query.q ?? null,
      ),
    );
  }

  /**
   * « Valider » : le geste a lieu chez son propriétaire, la trace s'écrit.
   * Valider sa propre proposition demande en plus le droit propre, lu dans
   * l'accès que la garde a résolu. Une proposition déjà validée répond
   * `alreadyApproved`, sans erreur. Une fois par intention. 403 : l'auteur
   * sans son droit propre ; 409 : le refus du propriétaire (la proposition
   * est close), une panne (validez de nouveau), une validation en cours.
   */
  @Post("proposals/:proposalId/approval")
  @RequirePermission("b2b_accounting_adjustments_approval:write")
  @HttpCode(HttpStatus.OK)
  approve(
    @Param("proposalId") proposalId: string,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
    @StaffPermissions() permissions: readonly StaffPermission[],
  ): Promise<AdjustmentProposalApprovalView> {
    return this.commands.execute<ApproveProposalCommand, ProposalApproval>(
      new ApproveProposalCommand(
        proposalId,
        staffUserId,
        intentKey,
        hasStaffPermission(permissions, "b2b_accounting_adjustments_self_approval:write")
          ? "granted_right"
          : "refused",
      ),
    );
  }

  /** « Refuser », avec une note obligatoire (400 sans elle). Une fois par intention. */
  @Post("proposals/:proposalId/rejection")
  @RequirePermission("b2b_accounting_adjustments_approval:write")
  @HttpCode(HttpStatus.NO_CONTENT)
  async reject(
    @Param("proposalId") proposalId: string,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
    @Body(new ZodBody(rejectAdjustmentProposalPayloadSchema))
    payload: RejectAdjustmentProposalPayload,
  ): Promise<void> {
    await this.commands.execute<RejectProposalCommand, void>(
      new RejectProposalCommand(proposalId, staffUserId, intentKey, payload.note),
    );
  }

  /** « Retirer » sa propre proposition (403 pour un autre). Une fois par intention. */
  @Post("proposals/:proposalId/withdrawal")
  @HttpCode(HttpStatus.NO_CONTENT)
  async withdraw(
    @Param("proposalId") proposalId: string,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<void> {
    await this.commands.execute<WithdrawProposalCommand, void>(
      new WithdrawProposalCommand(proposalId, staffUserId, intentKey),
    );
  }
}
