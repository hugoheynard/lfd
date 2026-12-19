import { Body, Controller, HttpCode, HttpStatus, Param, Post } from "@nestjs/common";
import { CommandBus } from "@nestjs/cqrs";

import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../platform/auth/staff.decorator.js";
import { IntentKey } from "../../../../platform/shared/http/intent-key.decorator.js";
import { ZodBody } from "../../../../platform/shared/http/zod-body.pipe.js";
import { RefundPurchaseCommand } from "../application/refund-purchase.js";
import { refundPurchaseSchema, type RefundPurchaseBody } from "./refund-payloads.js";

/**
 * **Rembourser** (`plan-e5.md`, § 6.2 et § 7), sous `/folie-event/admin` : le
 * droit à part `folie_event_refunds` — l'argent ne part que par lui —, une clé
 * d'intention par clic, et le mur entre sociétés : une commande d'une autre
 * société répond 404.
 */
@Controller("admin")
@AdminSurface("folie_event_refunds")
export class AdminPurchaseRefundsController {
  constructor(private readonly commands: CommandBus) {}

  /** Des billets d'une commande payée, ou une commande payée sans place, entière. */
  @Post("purchases/:id/refunds")
  @HttpCode(HttpStatus.NO_CONTENT)
  async refund(
    @Param("id") id: string,
    @Body(new ZodBody(refundPurchaseSchema)) body: RefundPurchaseBody,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<void> {
    await this.commands.execute<RefundPurchaseCommand, void>(
      new RefundPurchaseCommand(id, body.ticketIds, staffUserId, intentKey),
    );
  }
}
