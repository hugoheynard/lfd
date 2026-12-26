import {
  type InvoiceSeparationView,
  setInvoiceSeparationPayloadSchema,
  type SetInvoiceSeparationPayload,
} from "@lfd/backoffice-contracts";
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Put } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";
import { AdminSurface, RequirePermission } from "../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../platform/auth/staff.decorator.js";
import { Idempotent } from "../../../platform/shared/http/idempotent.decorator.js";
import { ZodBody } from "../../../platform/shared/http/zod-body.pipe.js";
import { SetOrderInvoiceSeparationCommand } from "../application/commands/set-order-invoice-separation.command.js";
import { GetOrderInvoiceSeparationQuery } from "../application/queries/get-order-invoice-separation.query.js";

/**
 * **« Facturer à part » une commande, vu de l'équipe** (plan
 * `plan-facturer-une-commande-a-part.md`, § 4.3). Même surface et même droit
 * que l'engagement budgétaire ({@link AdminOrderBudgetCommitmentController}).
 */
@Controller("admin/orders")
@AdminSurface("b2b_orders")
export class AdminOrderInvoiceSeparationController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  /** Sur quelle facture part la commande, et si le choix peut changer. `404` : commande inconnue. */
  @Get(":orderId/invoice-separation")
  @AgentRead("Sur quelle facture part une commande : à part, ou l'habituelle du client")
  separation(@Param("orderId") orderId: string): Promise<InvoiceSeparationView> {
    return this.queries.execute<GetOrderInvoiceSeparationQuery, InvoiceSeparationView>(
      new GetOrderInvoiceSeparationQuery(orderId),
    );
  }

  /**
   * Corps `{ separate: boolean }`. `204` : la carte se relit. Refus : commande
   * inconnue (`404`) ; sans facture de période, déjà engagée, dans un devis de
   * période, payeur sur devis, ou complément d'une autre (`409`
   * `invoice_separation.*`).
   */
  @Put(":orderId/invoice-separation")
  @RequirePermission("b2b_place_order:write")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "état posé : rejouée, la même valeur relue sous verrou est déjà celle de la commande, l'agrégat ne change rien et rien n'est journalisé",
  )
  async set(
    @Param("orderId") orderId: string,
    @StaffUserId() staffUserId: string,
    @Body(new ZodBody(setInvoiceSeparationPayloadSchema)) payload: SetInvoiceSeparationPayload,
  ): Promise<void> {
    await this.commands.execute<SetOrderInvoiceSeparationCommand, void>(
      new SetOrderInvoiceSeparationCommand(orderId, staffUserId, payload.separate),
    );
  }
}
