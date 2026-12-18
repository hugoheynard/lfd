import type {
  FolieEventDoorAccessIssuedView,
  FolieEventDoorAccessView,
} from "../application/door-access.views.js";
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";
import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../platform/auth/staff.decorator.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import { IntentKey } from "../../../../platform/shared/http/intent-key.decorator.js";
import { ZodBody } from "../../../../platform/shared/http/zod-body.pipe.js";
import { IssueDoorAccessCommand } from "../application/issue-door-access.js";
import { ListDoorAccessesQuery } from "../application/list-door-accesses.js";
import { RevokeDoorAccessCommand } from "../application/revoke-door-access.js";
import { issueDoorAccessSchema, type IssueDoorAccessBody } from "./door-payloads.js";

/**
 * Les accès des téléphones de porte (`plan-e3.md`, § 7.1), sous
 * `/folie-event/admin` : le droit de la porte, et le mur entre sociétés — une
 * séance ou un accès d'une autre société répond 404.
 */
@Controller("admin")
@AdminSurface("folie_event_door")
export class AdminDoorAccessesController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  /** Rend **une fois** le code d'ouverture, à afficher en QR ; un rejeu de la même intention reçoit un 409. */
  @Post("sessions/:id/door-accesses")
  issue(
    @Param("id") sessionId: string,
    @Body(new ZodBody(issueDoorAccessSchema)) body: IssueDoorAccessBody,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<FolieEventDoorAccessIssuedView> {
    return this.commands.execute<IssueDoorAccessCommand, FolieEventDoorAccessIssuedView>(
      new IssueDoorAccessCommand(sessionId, body.label, staffUserId, intentKey),
    );
  }

  @Get("sessions/:id/door-accesses")
  @AgentRead(
    "Les accès des téléphones de porte d'une séance de Folie Event, avec leur état (en attente, ouvert, expiré, coupé) ; jamais de code",
  )
  list(
    @Param("id") sessionId: string,
    @StaffUserId() staffUserId: string,
  ): Promise<readonly FolieEventDoorAccessView[]> {
    return this.queries.execute<ListDoorAccessesQuery, readonly FolieEventDoorAccessView[]>(
      new ListDoorAccessesQuery(sessionId, staffUserId),
    );
  }

  /** Le téléphone ne scanne plus et ne dépose plus rien, dès sa requête suivante. */
  @Post("door-accesses/:id/revoke")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "pose un état : un accès déjà coupé ne change plus (UPDATE … WHERE revoked_at IS NULL), rien ne s'écrit ni ne se journalise",
  )
  async revoke(@Param("id") id: string, @StaffUserId() staffUserId: string): Promise<void> {
    await this.commands.execute<RevokeDoorAccessCommand, void>(
      new RevokeDoorAccessCommand(id, staffUserId),
    );
  }
}
