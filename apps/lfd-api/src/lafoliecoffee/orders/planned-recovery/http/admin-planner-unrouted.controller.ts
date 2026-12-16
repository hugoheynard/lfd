import type { UnroutedPlannedColumnDrafted, UnroutedPlannedColumnView } from "@lfd/contracts";
import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Req,
  UnauthorizedException,
} from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import {
  AdminSurface,
  RequirePermission,
} from "../../../../platform/auth/admin-surface.decorator.js";
import type { AuthenticatedStaffRequest } from "../../../../platform/auth/staff-principal.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import { DraftUnroutedPlannedColumnCommand } from "../application/commands/draft-unrouted-planned-column.command.js";
import { ListUnroutedPlannedColumnsQuery } from "../application/queries/list-unrouted-planned-columns.query.js";
import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";

/**
 * **Les commandes planifiées à reprendre**
 * (`documentation/commandes/planificateur/plan-reprise-commande-sans-creneau.md`, § 3.1–3.2) :
 * manquées parce que le client n'a jamais choisi son mode ni son heure.
 *
 * La liste se lit au droit `b2b_subscriptions:read` — le public de la cloche
 * qui les annonce. « Reprendre en saisie » ouvre le brouillon de la saisie,
 * et en prend le droit : `b2b_place_order:write`.
 */
@Controller("admin/planner/unrouted")
@AdminSurface("b2b_subscriptions")
export class AdminPlannerUnroutedController {
  constructor(
    private readonly queries: QueryBus,
    private readonly commands: CommandBus,
  ) {}

  @Get()
  @AgentRead("Les commandes planifiées manquées faute de mode ou d'heure, à reprendre")
  @RequirePermission("b2b_subscriptions:read")
  async list(): Promise<readonly UnroutedPlannedColumnView[]> {
    return this.queries.execute<
      ListUnroutedPlannedColumnsQuery,
      readonly UnroutedPlannedColumnView[]
    >(new ListUnroutedPlannedColumnsQuery());
  }

  /** Crée le brouillon de saisie de la société de la colonne ; 409 s'il y en a déjà un. */
  @Post(":columnId/draft")
  @HttpCode(HttpStatus.CREATED)
  @RequirePermission("b2b_place_order:write")
  @Idempotent(
    "crée le brouillon de la société : rejouée, la création bute sur l'unicité du brouillon par société et répond 409, sans rien réécrire",
  )
  async draft(
    @Req() request: AuthenticatedStaffRequest,
    @Param("columnId") columnId: string,
  ): Promise<UnroutedPlannedColumnDrafted> {
    return this.commands.execute<DraftUnroutedPlannedColumnCommand, UnroutedPlannedColumnDrafted>(
      new DraftUnroutedPlannedColumnCommand(columnId, staffUserIdOf(request)),
    );
  }
}

/** Qui reprend, résolu par `StaffAccessGuard` — cf. `AdminOrderDraftsController`. */
function staffUserIdOf(request: AuthenticatedStaffRequest): string {
  const staffUserId = request.access?.staffUserId;
  if (staffUserId === undefined || staffUserId === "") {
    throw new UnauthorizedException("Identité staff absente de la requête.");
  }
  return staffUserId;
}
