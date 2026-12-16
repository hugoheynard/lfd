import { AdminSurface, RequirePermission } from "../../../platform/auth/admin-surface.decorator.js";
import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";
import { Idempotent } from "../../../platform/shared/http/idempotent.decorator.js";
import { Controller, Get, HttpCode, HttpStatus, Post } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { RecordCockpitShownCommand } from "../application/commands/record-cockpit-shown.command.js";
import { GetCockpitQuery } from "../application/queries/get-cockpit.query.js";
import type { LeadScoreView } from "@lfd/backoffice-contracts";

/**
 * Surface **staff** du cockpit : la queue « 5 meilleurs coups du jour », lue du
 * read-model matérialisé `lead_score`. Même montage `@AdminSurface` que les autres
 * Surface staff murée par `@AdminSurface` : identité vérifiée, puis périmètre.
 */
@Controller("admin/cockpit")
@AdminSurface("b2b_growth")
export class AdminCockpitController {
  constructor(
    private readonly queries: QueryBus,
    private readonly commands: CommandBus,
  ) {}

  @Get()
  @AgentRead("Les cinq meilleurs coups commerciaux du jour : quel client appeler, et pourquoi")
  list(): Promise<LeadScoreView[]> {
    return this.queries.execute<GetCockpitQuery, LeadScoreView[]>(new GetCockpitQuery());
  }

  /**
   * L'écran vient d'afficher la queue. Sous la LECTURE : qui regarde le cockpit
   * le dit, il ne règle rien.
   */
  @Post("shown")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent("clé reco.shown par sujet et par recalcul : le rejeu n'inscrit rien de plus")
  @RequirePermission("b2b_growth:read")
  async shown(): Promise<void> {
    await this.commands.execute<RecordCockpitShownCommand, void>(new RecordCockpitShownCommand());
  }
}
