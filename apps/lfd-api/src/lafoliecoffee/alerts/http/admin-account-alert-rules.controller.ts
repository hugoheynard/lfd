import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import {
  accountAlertOverrideSchema,
  alertKindSchema,
  type AccountAlertOverride,
  type AccountAlertRuleView,
  type AlertKind,
} from "@lfd/backoffice-contracts";
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Put,
} from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { StaffUserId } from "../../../platform/auth/staff.decorator.js";
import { ZodBody } from "../../../platform/shared/http/zod-body.pipe.js";
import { ClearAccountAlertOverrideCommand } from "../application/commands/clear-account-alert-override.command.js";
import { SaveAccountAlertOverrideCommand } from "../application/commands/save-account-alert-override.command.js";
import { GetAccountAlertRulesQuery } from "../application/queries/get-account-alert-rules.query.js";
import { Idempotent } from "../../../platform/shared/http/idempotent.decorator.js";
import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";

/**
 * Les alertes **vues depuis un compte** (fiche client, onglet Alertes) : la règle
 * globale rappelée, la dérogation éventuelle, et ce qui s'applique.
 *
 * Écrire une dérogation, c'est `PUT` ; revenir au réglage global, c'est
 * `DELETE` — et pas un `PUT` d'un mode « hérité ». L'absence de ligne **est**
 * l'héritage : lui donner une représentation écrite créerait deux façons de dire
 * la même chose, dont une seule serait vraie.
 */
@Controller("admin/companies/:companyId/alert-rules")
@AdminSurface("b2b_alerts")
export class AdminAccountAlertRulesController {
  constructor(
    private readonly queries: QueryBus,
    private readonly commands: CommandBus,
  ) {}

  @Get()
  @AgentRead("Les règles d'alerte qui s'appliquent à un client, dérogations comprises")
  async list(@Param("companyId") companyId: string): Promise<AccountAlertRuleView[]> {
    return this.queries.execute<GetAccountAlertRulesQuery, AccountAlertRuleView[]>(
      new GetAccountAlertRulesQuery(companyId),
    );
  }

  @Put()
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "pose la dérogation d'alerte du compte (upsert), ou la retire si elle égale la règle globale : rejouée, la même ligne reste et rien n'est journalisé",
  )
  async save(
    @Param("companyId") companyId: string,
    @Body(new ZodBody(accountAlertOverrideSchema)) override: AccountAlertOverride,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<SaveAccountAlertOverrideCommand, void>(
      new SaveAccountAlertOverrideCommand(companyId, override, staffUserId),
    );
  }

  @Delete(":kind")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "retire la dérogation par `deleteMany` : rejouée, il n'y a plus rien à retirer et rien ne s'écrit",
  )
  async clear(@Param("companyId") companyId: string, @Param("kind") kind: string): Promise<void> {
    await this.commands.execute<ClearAccountAlertOverrideCommand, void>(
      new ClearAccountAlertOverrideCommand(companyId, parseKind(kind)),
    );
  }
}

/** Le type vient de l'URL ici : il se valide à la frontière, comme un corps. */
function parseKind(raw: string): AlertKind {
  const parsed = alertKindSchema.safeParse(raw);
  if (!parsed.success) {
    throw new BadRequestException(`Type d'alerte inconnu : ${raw}`);
  }
  return parsed.data;
}
