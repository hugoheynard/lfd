import {
  type CorrectExternalOrderNumberPayload,
  correctExternalOrderNumberPayloadSchema,
  type MyExternalOrderNumberView,
} from "@lfd/contracts";
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Put } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AdminSurface, RequirePermission } from "../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../platform/auth/staff.decorator.js";
import { Idempotent } from "../../../platform/shared/http/idempotent.decorator.js";
import { ZodBody } from "../../../platform/shared/http/zod-body.pipe.js";
import { CorrectExternalOrderNumberCommand } from "../application/commands/correct-external-order-number.command.js";
import { GetExternalOrderNumberAcceptanceQuery } from "../application/queries/get-external-order-number-acceptance.query.js";
import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";

/**
 * **La référence de commande du client, corrigée par l'équipe** (plan
 * `reference-de-commande-du-client.md`, § 3), tant que la comptabilité n'a pas
 * pris la commande ; et, pour la saisie, si la société accepte une
 * référence. Même surface et même droit que l'engagement budgétaire
 * ({@link AdminOrderBudgetCommitmentController}).
 */
@Controller("admin")
@AdminSurface("b2b_orders")
export class AdminOrderExternalOrderNumberController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  /**
   * **Le champ de la saisie paraît-il ?** — la règle même de la passation,
   * pour la société qui commande. Sous le droit de la saisie, pas de la
   * fiche client : le comptoir saisit sans lire la fiche. Une société
   * inconnue n'accepte rien (`{ accepted: false }`) ; la passation dira
   * `404` si on la lui envoie.
   */
  @Get("orders/external-order-number-policy/:companyId")
  @AgentRead("Si un client peut donner sa propre référence à la commande")
  @RequirePermission("b2b_place_order:write")
  acceptance(@Param("companyId") companyId: string): Promise<MyExternalOrderNumberView> {
    return this.queries.execute<GetExternalOrderNumberAcceptanceQuery, MyExternalOrderNumberView>(
      new GetExternalOrderNumberAcceptanceQuery(companyId),
    );
  }

  /**
   * Corps `{ externalOrderNumber: string | null }` ; `null` ou vide l'efface.
   * `204` : la commande se relit (`GET admin/orders/:id`). Refus : forme
   * (`400` `external_order_number.invalid`), commande inconnue (`404`),
   * facturée ou engagée (`409` `external_order_number.already_invoiced`),
   * dans un devis de période en attente (`409`), référence posée pour une
   * société qui n'en donne pas (`409` `external_order_number.not_accepted`).
   */
  @Put("orders/:orderId/external-order-number")
  @RequirePermission("b2b_place_order:write")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "état posé : rejouée, la même valeur relue sous verrou est déjà celle de la commande, l'agrégat ne change rien et rien n'est journalisé",
  )
  async correct(
    @Param("orderId") orderId: string,
    @StaffUserId() staffUserId: string,
    @Body(new ZodBody(correctExternalOrderNumberPayloadSchema))
    payload: CorrectExternalOrderNumberPayload,
  ): Promise<void> {
    await this.commands.execute<CorrectExternalOrderNumberCommand, void>(
      new CorrectExternalOrderNumberCommand(
        orderId,
        { kind: "staff", staffUserId },
        payload.externalOrderNumber,
      ),
    );
  }
}
