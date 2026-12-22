import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import type { SupportRequestView } from "@lfd/backoffice-contracts";
import { Controller, Get, HttpCode, HttpStatus, Param, Post, Query } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";
import { z } from "zod";

import { HandleSupportRequestCommand } from "../application/commands/handle-support-request.command.js";
import { ListSupportRequestsQuery } from "../application/queries/list-support-requests.query.js";
import { Idempotent } from "../../../platform/shared/http/idempotent.decorator.js";
import { ZodQuery } from "../../../platform/shared/http/zod-body.pipe.js";
import { flagFilter } from "../../../platform/shared/http/query-filters.js";
import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";

const supportFilters = z.strictObject({ all: flagFilter });

/**
 * Surface **staff** des demandes de contact : la file, et sa clôture.
 *
 * Jusqu'ici le client remplissait un formulaire (canal, numéro, disponibilité,
 * message) qu'aucune surface ne lisait — la vue admin n'en tirait qu'un booléen.
 * Même montage `@AdminSurface` que les autres `/admin/*`.
 */
@Controller("admin/support-requests")
@AdminSurface("b2b_support")
export class AdminSupportController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  /** Les demandes ouvertes par défaut ; `?all=true` rend aussi l'historique. */
  @Get()
  @AgentRead("Les demandes d'aide des clients, ouvertes ou toutes")
  list(
    @Query(new ZodQuery(supportFilters)) filters: z.infer<typeof supportFilters>,
  ): Promise<readonly SupportRequestView[]> {
    return this.queries.execute<ListSupportRequestsQuery, readonly SupportRequestView[]>(
      new ListSupportRequestsQuery(!filters.all),
    );
  }

  @Post(":id/handle")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "clôt la demande : rejouée, la clôture conditionnée en base ne réécrit pas la date et le traitement ne repart pas",
  )
  async handle(@Param("id") id: string): Promise<void> {
    await this.commands.execute<HandleSupportRequestCommand, void>(
      new HandleSupportRequestCommand(id),
    );
  }
}
