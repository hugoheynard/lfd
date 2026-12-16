import {
  manualInvoiceSettingsPayloadSchema,
  type ManualInvoiceSettingsPayload,
  type ManualInvoiceSettingsView,
} from "@lfd/backoffice-contracts";
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Put } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../platform/auth/staff.decorator.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import { ZodBody } from "../../../../platform/shared/http/zod-body.pipe.js";
import { SaveManualInvoiceSettingsCommand } from "../application/commands/save-manual-invoice-settings.command.js";
import { GetManualInvoiceSettingsQuery } from "../application/queries/get-manual-invoice-settings.query.js";
import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";

/**
 * Surface **staff** des réglages de la facture libre d'une société
 * émettrice, dans l'espace Finance (`plan-facture-libre.md`, § 2.6 ter).
 */
@Controller("admin/accounting/manual-invoice-settings")
@AdminSurface("company_finance")
export class AdminManualInvoiceSettingsController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  /** Les réglages de la société, ou les défauts si elle n'a rien réglé. `404` : société inconnue. */
  @Get(":legalEntityId")
  @AgentRead("Les réglages de la facture libre d'une société émettrice")
  read(@Param("legalEntityId") legalEntityId: string): Promise<ManualInvoiceSettingsView> {
    return this.queries.execute<GetManualInvoiceSettingsQuery, ManualInvoiceSettingsView>(
      new GetManualInvoiceSettingsQuery(legalEntityId),
    );
  }

  /** Pose les réglages. `400` : délai hors bornes, code « clients divers » hors de la forme `C…`. */
  @Put(":legalEntityId")
  @Idempotent("pose des valeurs : le rejeu trouve les mêmes, n'écrit et ne journalise rien")
  @HttpCode(HttpStatus.NO_CONTENT)
  async save(
    @Param("legalEntityId") legalEntityId: string,
    @Body(new ZodBody(manualInvoiceSettingsPayloadSchema)) payload: ManualInvoiceSettingsPayload,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<SaveManualInvoiceSettingsCommand, void>(
      new SaveManualInvoiceSettingsCommand(legalEntityId, payload, staffUserId),
    );
  }
}
