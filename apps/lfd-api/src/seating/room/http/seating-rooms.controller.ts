import type { SeatingRoomView } from "@lfd/backoffice-contracts";
import { Body, Controller, Get, HttpCode, Param, Post, Put, Query } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";
import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../platform/auth/staff.decorator.js";
import { Idempotent } from "../../../platform/shared/http/idempotent.decorator.js";
import { IntentKey } from "../../../platform/shared/http/intent-key.decorator.js";
import { ZodBody, ZodQuery } from "../../../platform/shared/http/zod-body.pipe.js";
import { ArchiveSeatingRoomCommand } from "../application/archive-room.js";
import { CorrectSeatingRoomCommand } from "../application/correct-room.js";
import { DrawSeatingRoomCommand } from "../application/draw-room.js";
import { GetSeatingRoomQuery } from "../application/get-room.js";
import { ListSeatingRoomsQuery } from "../application/list-rooms.js";
import { RestoreSeatingRoomCommand } from "../application/restore-room.js";
import {
  correctRoomSchema,
  drawRoomSchema,
  roomFiltersSchema,
  roomTransitionSchema,
  type CorrectRoomBody,
  type DrawRoomBody,
  type RoomFilters,
  type RoomTransitionBody,
} from "./room-payloads.js";

/** Les salles des lieux que la personne gère. Adresse : `/seating/rooms`. */
@Controller("rooms")
@AdminSurface("seating_plans")
export class SeatingRoomsController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  @Get()
  @AgentRead("Les espaces dessinés d'un lieu, avec leur décor et leurs mises en place en service")
  list(
    @Query(new ZodQuery(roomFiltersSchema)) { placeType, placeId }: RoomFilters,
    @StaffUserId() staffUserId: string,
  ): Promise<readonly SeatingRoomView[]> {
    return this.queries.execute<ListSeatingRoomsQuery, readonly SeatingRoomView[]>(
      new ListSeatingRoomsQuery({ type: placeType, id: placeId }, staffUserId),
    );
  }

  @Get(":id")
  @AgentRead("Un espace dessiné, son décor et ses mises en place en service")
  one(@Param("id") id: string, @StaffUserId() staffUserId: string): Promise<SeatingRoomView> {
    return this.queries.execute<GetSeatingRoomQuery, SeatingRoomView>(
      new GetSeatingRoomQuery(id, staffUserId),
    );
  }

  @Post()
  async draw(
    @Body(new ZodBody(drawRoomSchema)) { place, ...drawing }: DrawRoomBody,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<{ readonly id: string }> {
    const id = await this.commands.execute<DrawSeatingRoomCommand, string>(
      new DrawSeatingRoomCommand(place, drawing, staffUserId, intentKey),
    );
    return { id };
  }

  @Put(":id")
  @HttpCode(204)
  @Idempotent("pose des valeurs : rejoué, le même dessin ne s'écrit ni ne se journalise")
  async correct(
    @Param("id") id: string,
    @Body(new ZodBody(correctRoomSchema)) { version, ...drawing }: CorrectRoomBody,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<CorrectSeatingRoomCommand, void>(
      new CorrectSeatingRoomCommand(id, drawing, version, staffUserId),
    );
  }

  @Post(":id/archive")
  @HttpCode(204)
  @Idempotent("pose un état : déjà archivée, rien ne s'écrit")
  async archive(
    @Param("id") id: string,
    @Body(new ZodBody(roomTransitionSchema)) { version }: RoomTransitionBody,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<ArchiveSeatingRoomCommand, void>(
      new ArchiveSeatingRoomCommand(id, version, staffUserId),
    );
  }

  @Post(":id/restore")
  @HttpCode(204)
  @Idempotent("pose un état : déjà en service, rien ne s'écrit")
  async restore(
    @Param("id") id: string,
    @Body(new ZodBody(roomTransitionSchema)) { version }: RoomTransitionBody,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<RestoreSeatingRoomCommand, void>(
      new RestoreSeatingRoomCommand(id, version, staffUserId),
    );
  }
}
