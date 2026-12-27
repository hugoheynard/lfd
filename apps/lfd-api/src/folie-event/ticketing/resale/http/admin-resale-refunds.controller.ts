import { Controller, HttpCode, HttpStatus, Param, Post, UseInterceptors } from "@nestjs/common";
import { CommandBus } from "@nestjs/cqrs";

import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../platform/auth/staff.decorator.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import { TicketingKeysMissingInterceptor } from "../../keys/http/keys-missing.interceptor.js";
import { RetryResaleRefundCommand } from "../application/retry-resale-refund.js";

/** Le remboursement du vendeur d'un billet revendu (`plan-e6.md`, § 6.5), sous le droit de rembourser. */
@Controller("admin/resales/:listingId/refund")
@AdminSurface("folie_event_refunds")
@UseInterceptors(TicketingKeysMissingInterceptor)
export class AdminResaleRefundsController {
  constructor(private readonly commands: CommandBus) {}

  @Post()
  @Idempotent(
    "par nature : une décision par annonce (refund_decision_resale_listing_id_key), relue sous le verrou de la commande ; déjà remboursé, rien ne repart",
  )
  @HttpCode(HttpStatus.NO_CONTENT)
  async retry(
    @Param("listingId") listingId: string,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<RetryResaleRefundCommand, void>(
      new RetryResaleRefundCommand(listingId, staffUserId),
    );
  }
}
