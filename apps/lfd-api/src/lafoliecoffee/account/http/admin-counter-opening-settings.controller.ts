import {
  counterOpeningSettingsPayloadSchema,
  type CounterOpeningSettingsPayload,
  type CounterOpeningSettingsView,
} from "@lfd/backoffice-contracts";
import { Body, Controller, Get, HttpCode, HttpStatus, Put } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";
import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../platform/auth/staff.decorator.js";
import { Idempotent } from "../../../platform/shared/http/idempotent.decorator.js";
import { ZodBody } from "../../../platform/shared/http/zod-body.pipe.js";
import { SetCounterOpeningSettingsCommand } from "../application/commands/set-counter-opening-settings.command.js";
import { GetCounterOpeningSettingsQuery } from "../application/queries/get-counter-opening-settings.query.js";

/**
 * Réglage **staff** des ouvertures du comptoir (`plan-comptes-du-comptoir.md`,
 * § 3.8), sous `lfc_order_settings` comme les autres réglages du comptoir.
 */
@Controller("admin/counter-opening-settings")
@AdminSurface("lfc_order_settings")
export class AdminCounterOpeningSettingsController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  @Get()
  @AgentRead("Le réglage des ouvertures de compte au comptoir, et qui l'a posé")
  read(): Promise<CounterOpeningSettingsView> {
    return this.queries.execute<GetCounterOpeningSettingsQuery, CounterOpeningSettingsView>(
      new GetCounterOpeningSettingsQuery(),
    );
  }

  @Put()
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "pose une valeur : rejouée, la même requête repose les mêmes interrupteurs (seuls l'horodatage et l'auteur avancent), sans fait ni effet",
  )
  async update(
    @Body(new ZodBody(counterOpeningSettingsPayloadSchema)) payload: CounterOpeningSettingsPayload,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<SetCounterOpeningSettingsCommand, void>(
      new SetCounterOpeningSettingsCommand(payload, staffUserId),
    );
  }
}
