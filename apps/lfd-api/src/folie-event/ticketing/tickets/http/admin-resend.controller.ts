import { Controller, HttpCode, HttpStatus, Param, Post, UseInterceptors } from "@nestjs/common";
import { CommandBus } from "@nestjs/cqrs";

import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../platform/auth/staff.decorator.js";
import { IntentKey } from "../../../../platform/shared/http/intent-key.decorator.js";
import { TicketingKeysMissingInterceptor } from "../../keys/http/keys-missing.interceptor.js";
import { ResendTicketsCommand } from "../application/resend-tickets.js";

/**
 * **Renvoyer les billets** (`plan-e2.md`, § 8.2), sous `/folie-event/admin` :
 * le droit des inscrits, une clé d'intention par clic, et le mur entre
 * sociétés — une inscription ou une commande d'une autre société répond 404.
 */
@Controller("admin")
@AdminSurface("folie_event_guests")
@UseInterceptors(TicketingKeysMissingInterceptor)
export class AdminResendTicketsController {
  constructor(private readonly commands: CommandBus) {}

  /** L'e-mail des billets d'une inscription, à son adresse. */
  @Post("registrations/:id/resend")
  @HttpCode(HttpStatus.NO_CONTENT)
  async resendRegistration(
    @Param("id") id: string,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<void> {
    await this.commands.execute<ResendTicketsCommand, void>(
      new ResendTicketsCommand({ kind: "registration", id }, staffUserId, intentKey),
    );
  }

  /** L'e-mail des billets d'une commande payée, à l'adresse de l'acheteur. */
  @Post("purchases/:id/resend")
  @HttpCode(HttpStatus.NO_CONTENT)
  async resendPurchase(
    @Param("id") id: string,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<void> {
    await this.commands.execute<ResendTicketsCommand, void>(
      new ResendTicketsCommand({ kind: "purchase", id }, staffUserId, intentKey),
    );
  }
}
