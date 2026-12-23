import {
  establishRetailInvoicePayloadSchema,
  type EstablishRetailInvoicePayload,
  type RetailInvoiceCreatedView,
  type RetailInvoiceDeskView,
} from "@lfd/backoffice-contracts";
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";
import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../platform/auth/staff.decorator.js";
import { IntentKey } from "../../../../platform/shared/http/intent-key.decorator.js";
import { ZodBody } from "../../../../platform/shared/http/zod-body.pipe.js";
import { EstablishRetailInvoiceCommand } from "../application/commands/establish-retail-invoice.command.js";
import { SendRetailInvoiceNoticeCommand } from "../application/commands/send-retail-invoice-notice.command.js";
import { GetRetailInvoiceDeskQuery } from "../application/queries/get-retail-invoice-desk.query.js";

/**
 * **La facture d'un particulier, depuis la fiche commande** : l'établir à sa
 * demande, puis l'envoyer. Rien ne part tout seul. Son PDF est celui de toute
 * facture : `GET admin/accounting/invoices/:invoiceId/pdf`.
 */
@Controller("admin/accounting/orders/:orderId/retail-invoice")
@AdminSurface("b2b_accounting")
export class AdminOrderRetailInvoiceController {
  constructor(
    private readonly queries: QueryBus,
    private readonly commands: CommandBus,
  ) {}

  @Get()
  @AgentRead(
    "La facture d'une commande de particulier : si elle peut être établie, ce qu'on sait de l'acheteur, ou la facture et l'état de son e-mail",
  )
  desk(@Param("orderId") orderId: string): Promise<RetailInvoiceDeskView> {
    return this.queries.execute<GetRetailInvoiceDeskQuery, RetailInvoiceDeskView>(
      new GetRetailInvoiceDeskQuery(orderId),
    );
  }

  /** « Établir la facture ». Par intention : un double clic n'émet qu'une facture. */
  @Post()
  @HttpCode(HttpStatus.CREATED)
  async establish(
    @Param("orderId") orderId: string,
    @Body(new ZodBody(establishRetailInvoicePayloadSchema)) payload: EstablishRetailInvoicePayload,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<RetailInvoiceCreatedView> {
    const id = await this.commands.execute<EstablishRetailInvoiceCommand, string>(
      new EstablishRetailInvoiceCommand(orderId, payload, staffUserId, intentKey),
    );
    return { id };
  }

  /** « Envoyer » : fait partir l'e-mail retenu, une fois. `409` sans adresse, ou déjà partie. */
  @Post("notice")
  @HttpCode(HttpStatus.NO_CONTENT)
  async sendNotice(
    @Param("orderId") orderId: string,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<void> {
    await this.commands.execute<SendRetailInvoiceNoticeCommand, void>(
      new SendRetailInvoiceNoticeCommand(orderId, staffUserId, intentKey),
    );
  }
}
