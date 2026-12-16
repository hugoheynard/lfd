import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import {
  type AlertRuleView,
  type SaveAlertRulePayload,
  saveAlertRulePayloadSchema,
} from "@lfd/backoffice-contracts";
import { Body, Controller, Get, HttpCode, HttpStatus, Put } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { StaffUserId } from "../../../platform/auth/staff.decorator.js";
import { ZodBody } from "../../../platform/shared/http/zod-body.pipe.js";
import { SaveAlertRuleCommand } from "../application/commands/save-alert-rule.command.js";
import { ListAlertRulesQuery } from "../application/queries/list-alert-rules.query.js";
import { Idempotent } from "../../../platform/shared/http/idempotent.decorator.js";
import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";

/**
 * Les **réglages globaux d'alerte**, côté staff (Commercial › Réglages ›
 * Alertes). Sous `b2b_commercial_alert` depuis le 2026-10-13 (Hugo : droits
 * granulaires) ; acquitter une alerte et régler celles d'un client restent
 * sous `b2b_alerts`. Aucun autre écran ne lit cette route (vérifié le
 * 2026-10-13). Geste de bascule : la ressource s'accorde à l'écran.
 *
 * Une seule route d'écriture, **sans le type dans l'URL** : le type est le
 * discriminant des paramètres, donc déjà dans le corps. Le mettre aussi dans le
 * chemin créerait un désaccord possible entre les deux, qu'il faudrait arbitrer.
 *
 * La charge porte la **version lue** (`expectedUpdatedAt`) : deux commerciaux sur
 * cet écran ne doivent pas s'écraser en silence. Un 409 dit lequel a perdu.
 */
@Controller("admin/alert-rules")
@AdminSurface("b2b_commercial_alert")
export class AdminAlertRulesController {
  constructor(
    private readonly queries: QueryBus,
    private readonly commands: CommandBus,
  ) {}

  @Get()
  @AgentRead("Les règles d'alerte générales")
  async list(): Promise<AlertRuleView[]> {
    return this.queries.execute<ListAlertRulesQuery, AlertRuleView[]>(new ListAlertRulesQuery());
  }

  @Put()
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "écrit la règle sous la version attendue (`expectedUpdatedAt`) : rejouée, la version a avancé et le geste est refusé (409) sans rien écrire",
  )
  async save(
    @Body(new ZodBody(saveAlertRulePayloadSchema)) payload: SaveAlertRulePayload,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<SaveAlertRuleCommand, void>(
      new SaveAlertRuleCommand(
        payload.rule,
        staffUserId,
        payload.expectedUpdatedAt === null ? null : new Date(payload.expectedUpdatedAt),
      ),
    );
  }
}
