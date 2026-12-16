import {
  type ExternalOrderNumberScopePayload,
  externalOrderNumberScopePayloadSchema,
  type ExternalOrderNumberScopeView,
} from "@lfd/contracts";
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Put } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../platform/auth/staff.decorator.js";
import { Idempotent } from "../../../platform/shared/http/idempotent.decorator.js";
import { ZodBody } from "../../../platform/shared/http/zod-body.pipe.js";
import { SetExternalOrderNumberScopeCommand } from "../application/commands/set-external-order-number-scope.command.js";
import { GetExternalOrderNumberScopeQuery } from "../application/queries/get-external-order-number-scope.query.js";
import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";

/**
 * **« Ce client donne une référence de commande »**, sur la fiche client (plan
 * `documentation/commandes/passation/reference-de-commande-du-client.md`,
 * § 1). Même surface et même droit (`b2b_companies`, lecture et
 * écriture) que la fiche du service Chorus
 * ({@link AdminCompanyChorusServiceController}).
 */
@Controller("admin/companies")
@AdminSurface("b2b_companies")
export class AdminCompanyExternalOrderNumberController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  /** Le réglage de la société et, pour un principal, de chacun de ses sites ; `404` : inconnue. */
  @Get(":companyId/external-order-number")
  @AgentRead("Si un client donne une référence de commande, et chacun de ses sites")
  read(@Param("companyId") companyId: string): Promise<ExternalOrderNumberScopeView> {
    return this.queries.execute<GetExternalOrderNumberScopeQuery, ExternalOrderNumberScopeView>(
      new GetExternalOrderNumberScopeQuery(companyId),
    );
  }

  /**
   * Règle la société et les sites cités, en une transaction ; `204`. `409`
   * `external_order_number.foreign_site` : un site n'est pas un des siens ;
   * `400` `external_order_number.repeated_site` : un site cité deux fois.
   */
  @Put(":companyId/external-order-number")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "état posé : rejoué, chaque case relue est déjà dans l'état demandé, l'agrégat ne change rien et rien n'est journalisé",
  )
  async set(
    @Param("companyId") companyId: string,
    @StaffUserId() staffUserId: string,
    @Body(new ZodBody(externalOrderNumberScopePayloadSchema))
    payload: ExternalOrderNumberScopePayload,
  ): Promise<void> {
    await this.commands.execute<SetExternalOrderNumberScopeCommand, void>(
      new SetExternalOrderNumberScopeCommand(companyId, staffUserId, payload),
    );
  }
}
