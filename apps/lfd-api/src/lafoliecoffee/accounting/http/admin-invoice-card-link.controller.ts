import {
  revokeInvoiceCardLinkPayloadSchema,
  type InvoiceCardLinkView,
  type RevokeInvoiceCardLinkPayload,
} from "@lfd/backoffice-contracts";
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";
import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../platform/auth/staff.decorator.js";
import { Idempotent } from "../../../platform/shared/http/idempotent.decorator.js";
import { IntentKey } from "../../../platform/shared/http/intent-key.decorator.js";
import { ZodBody } from "../../../platform/shared/http/zod-body.pipe.js";
import { RefundInvoiceOverpaymentCommand } from "../application/commands/refund-invoice-overpayment.command.js";
import { ReopenInvoiceCardLinkCommand } from "../application/commands/reopen-invoice-card-link.command.js";
import { RevokeInvoiceCardLinkCommand } from "../application/commands/revoke-invoice-card-link.command.js";
import { GetInvoiceCardLinkQuery } from "../application/queries/get-invoice-card-link.query.js";

/**
 * **Le lien de paiement d'une facture à payer par carte, sur sa fiche staff**
 * (plan `plan-facture-payee-par-lien.md`, § 5.3 et § 9.1 B3) : le lire
 * (recopier son adresse), le révoquer, le rouvrir, et rembourser un
 * trop-perçu. Lecture sous `b2b_accounting:read`, gestes sous
 * `b2b_accounting:write`, déduits du verbe.
 */
@Controller("admin/accounting/invoices/:invoiceId/card-link")
@AdminSurface("b2b_accounting")
export class AdminInvoiceCardLinkController {
  constructor(
    private readonly queries: QueryBus,
    private readonly commands: CommandBus,
  ) {}

  @Get()
  @AgentRead(
    "Le lien de paiement d'une facture à payer par carte : son adresse vivante, le jour où il l'a réglée, et le trop-perçu à rembourser",
  )
  read(@Param("invoiceId") invoiceId: string): Promise<InvoiceCardLinkView> {
    return this.queries.execute<GetInvoiceCardLinkQuery, InvoiceCardLinkView>(
      new GetInvoiceCardLinkQuery(invoiceId),
    );
  }

  @Post("revoke")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent("un lien déjà révoqué ne l'est pas deux fois : sans lien vivant, rien ne s'écrit")
  async revoke(
    @Param("invoiceId") invoiceId: string,
    @Body(new ZodBody(revokeInvoiceCardLinkPayloadSchema)) payload: RevokeInvoiceCardLinkPayload,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<RevokeInvoiceCardLinkCommand, void>(
      new RevokeInvoiceCardLinkCommand(invoiceId, payload.reason, staffUserId),
    );
  }

  @Post("reopen")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent("un sujet n'a qu'un lien vivant : rejouée, l'ouverture rend celui qui vit")
  async reopen(
    @Param("invoiceId") invoiceId: string,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<ReopenInvoiceCardLinkCommand, void>(
      new ReopenInvoiceCardLinkCommand(invoiceId, staffUserId),
    );
  }

  /** « Rembourser le trop-perçu » ; 409 nommé s'il n'y a rien au-delà de ce que la facture garde. */
  @Post("refund-overpayment")
  @HttpCode(HttpStatus.NO_CONTENT)
  async refundOverpayment(
    @Param("invoiceId") invoiceId: string,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<void> {
    await this.commands.execute<RefundInvoiceOverpaymentCommand, void>(
      new RefundInvoiceOverpaymentCommand(invoiceId, staffUserId, intentKey),
    );
  }
}
