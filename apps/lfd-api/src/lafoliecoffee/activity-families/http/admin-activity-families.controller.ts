import {
  type ActivityFamiliesView,
  type ReplaceActivityFamiliesPayload,
  replaceActivityFamiliesPayloadSchema,
} from "@lfd/backoffice-contracts";
import { Body, Controller, Get, Put } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import { Idempotent } from "../../../platform/shared/http/idempotent.decorator.js";
import { ZodBody } from "../../../platform/shared/http/zod-body.pipe.js";
import { ReplaceActivityFamiliesCommand } from "../application/commands/replace-activity-families.command.js";
import { GetActivityFamiliesQuery } from "../application/queries/get-activity-families.query.js";
import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";

/**
 * Surface **staff** des familles d'activité (Réglages ▸ Commercial ▸ Familles
 * d'activité). Le catalogue se lit et se remplace d'un bloc ; le `PUT` rend la
 * liste relue.
 */
@Controller("admin/activity-families")
@AdminSurface("b2b_growth")
export class AdminActivityFamiliesController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  @Get()
  @AgentRead("Les familles d'activité des clients")
  families(): Promise<ActivityFamiliesView> {
    return this.queries.execute<GetActivityFamiliesQuery, ActivityFamiliesView>(
      new GetActivityFamiliesQuery(),
    );
  }

  @Put()
  @Idempotent(
    "pose la liste entière : rejouée, elle réécrit les mêmes familles au même rang, et une famille neuve reprend la clé de la famille active de même nom",
  )
  async replace(
    @Body(new ZodBody(replaceActivityFamiliesPayloadSchema))
    payload: ReplaceActivityFamiliesPayload,
  ): Promise<ActivityFamiliesView> {
    await this.commands.execute<ReplaceActivityFamiliesCommand, void>(
      new ReplaceActivityFamiliesCommand(payload.families),
    );
    return this.families();
  }
}
