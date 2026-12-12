import { Body, Controller, HttpCode, HttpStatus, Post } from "@nestjs/common";
import { CommandBus } from "@nestjs/cqrs";

import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../platform/auth/staff.decorator.js";
import { IntentKey } from "../../../../platform/shared/http/intent-key.decorator.js";
import { ZodBody } from "../../../../platform/shared/http/zod-body.pipe.js";
import { IssueManualInvoiceCommand } from "../application/commands/issue-manual-invoice.command.js";
import {
  issueManualInvoicePayloadSchema,
  type IssueManualInvoicePayload,
} from "../application/issue-manual-invoice.payload.js";

/** Surface **staff** de la facture libre (`plan-facture-libre.md`, § 2.7). */
@Controller("admin/accounting/manual-invoices")
@AdminSurface("manual_invoices")
export class AdminManualInvoicesController {
  constructor(private readonly commands: CommandBus) {}

  /**
   * Émet une facture libre et rend son identifiant. Par intention : un double
   * clic n'émet qu'une facture. Les refus sont nommés (400, 404, 409).
   */
  @Post()
  @HttpCode(HttpStatus.CREATED)
  async issue(
    @Body(new ZodBody(issueManualInvoicePayloadSchema)) payload: IssueManualInvoicePayload,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<{ readonly id: string }> {
    const id = await this.commands.execute<IssueManualInvoiceCommand, string>(
      new IssueManualInvoiceCommand(payload, staffUserId, intentKey),
    );
    return { id };
  }
}
