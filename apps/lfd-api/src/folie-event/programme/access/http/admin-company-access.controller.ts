import type { FolieEventCompanyAccessView } from "@lfd/backoffice-contracts";
import { Controller, Delete, Get, HttpCode, Param, Put } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";
import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import { GetCompanyAccessQuery } from "../application/get-company-access.js";
import { GrantCompanyAccessCommand } from "../application/grant-company-access.js";
import { RevokeCompanyAccessCommand } from "../application/revoke-company-access.js";

/**
 * **Qui gère quelle société** (`documentation/folie-event/plan-e1.md`, § 6).
 *
 * Sous `folie_event_settings`, à part du programme : préparer des soirées
 * n'autorise pas à s'ouvrir celles d'une autre société. Adresse :
 * `/folie-event/admin/company-access`.
 */
@Controller("admin/company-access")
@AdminSurface("folie_event_settings")
export class AdminCompanyAccessController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  @Get()
  @AgentRead("Qui gère quelle société dans Folie Events")
  read(): Promise<FolieEventCompanyAccessView> {
    return this.queries.execute<GetCompanyAccessQuery, FolieEventCompanyAccessView>(
      new GetCompanyAccessQuery(),
    );
  }

  @Put(":staffUserId/companies/:legalEntityId")
  @HttpCode(204)
  @Idempotent(
    "pose un état : une société déjà ouverte à la personne ne s'écrit ni ne se journalise",
  )
  async grant(
    @Param("staffUserId") staffUserId: string,
    @Param("legalEntityId") legalEntityId: string,
  ): Promise<void> {
    await this.commands.execute<GrantCompanyAccessCommand, void>(
      new GrantCompanyAccessCommand(staffUserId, legalEntityId),
    );
  }

  @Delete(":staffUserId/companies/:legalEntityId")
  @HttpCode(204)
  @Idempotent("pose un état : retirer une société déjà retirée n'écrit ni ne journalise rien")
  async revoke(
    @Param("staffUserId") staffUserId: string,
    @Param("legalEntityId") legalEntityId: string,
  ): Promise<void> {
    await this.commands.execute<RevokeCompanyAccessCommand, void>(
      new RevokeCompanyAccessCommand(staffUserId, legalEntityId),
    );
  }
}
