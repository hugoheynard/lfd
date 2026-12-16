import {
  setAccountingSettingsPayloadSchema,
  type AccountingSettingsView,
  type SetAccountingSettingsPayload,
} from "@lfd/backoffice-contracts";
import { Body, Controller, Get, HttpCode, HttpStatus, Put } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../platform/auth/staff.decorator.js";
import { ZodBody } from "../../../platform/shared/http/zod-body.pipe.js";
import { SetAccountingSettingsCommand } from "../application/commands/set-accounting-settings.command.js";
import { GetAccountingSettingsQuery } from "../application/queries/get-accounting-settings.query.js";
import { Idempotent } from "../../../platform/shared/http/idempotent.decorator.js";
import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";

/**
 * Les **réglages de la comptabilité** — aujourd'hui le seul plafond d'un lien
 * libre (Hugo, 2026-09-25 : « `null` si pas de plafond »). Droit
 * `company_finance`, comme les liens qu'il borne.
 */
@Controller("admin/accounting/settings")
// Lu par l'espace Finance seul : le droit est `company_finance`.
@AdminSurface("company_finance")
export class AdminAccountingSettingsController {
  constructor(
    private readonly queries: QueryBus,
    private readonly commands: CommandBus,
  ) {}

  @Get()
  @AgentRead("Le plafond d'un lien de paiement libre")
  read(): Promise<AccountingSettingsView> {
    return this.queries.execute<GetAccountingSettingsQuery, AccountingSettingsView>(
      new GetAccountingSettingsQuery(),
    );
  }

  @Put()
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "pose une valeur : rejoué, le même plafond est trouvé égal et rien n'est écrit ni journalisé",
  )
  async write(
    @StaffUserId() staffUserId: string,
    @Body(new ZodBody(setAccountingSettingsPayloadSchema)) payload: SetAccountingSettingsPayload,
  ): Promise<void> {
    await this.commands.execute<SetAccountingSettingsCommand, void>(
      new SetAccountingSettingsCommand(payload.paymentLinkMaxCents, staffUserId),
    );
  }
}
