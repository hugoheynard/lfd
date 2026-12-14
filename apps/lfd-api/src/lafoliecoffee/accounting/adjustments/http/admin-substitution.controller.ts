import {
  previewSubstitutionPayloadSchema,
  proposeSubstitutionPayloadSchema,
  type AdjustmentProposalOutcomeView,
  type PreviewSubstitutionPayload,
  type ProposeSubstitutionPayload,
  type SubstitutionPreviewView,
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
import { ProposeSubstitutionCommand } from "../application/commands/propose-substitution.command.js";
import { PreviewSubstitutionQuery } from "../application/queries/preview-substitution.query.js";

/**
 * Surface du **remplacement d'un article** (`documentation/comptabilite/facturation/le-pointage-et-les-rattrapages.md`, partie 7), quatrième geste de la validation à deux. Sous
 * `b2b_accounting_adjustments` : l'aperçu demande `:read` (un `POST` qui ne
 * fait que lire), proposer `:write`. Valider passe par la route commune des
 * propositions.
 */
@Controller("admin/accounting/adjustments")
@AdminSurface("b2b_accounting_adjustments")
export class AdminSubstitutionController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  /**
   * L'aperçu : le bon remis avant et après, le remplaçant au prix de la
   * passation de la commande, la remise de plafond du prix choisi, ce que le
   * client paie après (`seen`) — ou le refus. Rien n'est écrit. 404 sur une commande
   * inconnue ; 400 sur un article sans quantité ou des options.
   */
  @Post("orders/:orderId/substitution/preview")
  @HttpCode(HttpStatus.OK)
  @RequirePermission("b2b_accounting_adjustments:read")
  @Idempotent("aperçu : le `POST` porte les articles à essayer, la requête n'écrit rien")
  preview(
    @Param("orderId") orderId: string,
    @Body(new ZodBody(previewSubstitutionPayloadSchema))
    payload: PreviewSubstitutionPayload,
  ): Promise<SubstitutionPreviewView> {
    return this.queries.execute<PreviewSubstitutionQuery, SubstitutionPreviewView>(
      new PreviewSubstitutionQuery(orderId, { lines: payload.lines }, payload.pricing),
    );
  }

  /**
   * « Un article remplacé » : propose, avec le `seen` de l'aperçu. Rien n'est
   * écrit sur la commande ; la cloche prévient qui valide. Rend l'id de la
   * proposition, et `applied` : validation à quatre yeux
   * éteinte, elle est aussitôt validée par son auteur. Une fois par intention (`Idempotency-Key`). 409 qui nomme
   * l'empêchement (le refus de l'aperçu, un bon, un prix ou une commande qui
   * ont changé depuis l'aperçu, une proposition qui attend déjà, un brouillon
   * modifié ou proposé entre-temps).
   */
  @Post("orders/:orderId/substitution/proposal")
  @HttpCode(HttpStatus.CREATED)
  propose(
    @Param("orderId") orderId: string,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
    @Body(new ZodBody(proposeSubstitutionPayloadSchema))
    payload: ProposeSubstitutionPayload,
  ): Promise<AdjustmentProposalOutcomeView> {
    return this.commands.execute<ProposeSubstitutionCommand, ProposalOutcome>(
      new ProposeSubstitutionCommand(
        orderId,
        staffUserId,
        intentKey,
        { lines: payload.lines },
        payload.pricing,
        payload.reasonCode,
        payload.reason,
        payload.seen,
        payload.draft ?? null,
      ),
    );
  }
}
