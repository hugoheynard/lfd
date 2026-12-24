import type {
  ChooseFolieEventSpacesPayload,
  FolieEventSpaceChoiceView,
} from "@lfd/backoffice-contracts";
import { Body, Controller, Get, HttpCode, Param, Put } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";
import { z } from "zod";

import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";
import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../platform/auth/staff.decorator.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import { ZodBody } from "../../../../platform/shared/http/zod-body.pipe.js";
import { ChooseSpacesCommand } from "../application/choose-spaces.js";
import { GetSpaceChoiceQuery } from "../application/get-space-choice.js";
import type { SpaceHolder } from "../domain/entities/space-choice.js";

const chooseSpacesSchema = z.strictObject({
  spaceIds: z.array(z.string().min(1)).nullable(),
  /** 0 : jamais choisi. */
  version: z.number().int().min(0),
}) satisfies z.ZodType<ChooseFolieEventSpacesPayload>;
type ChooseSpacesBody = z.infer<typeof chooseSpacesSchema>;

/** **Où se tient un événement**, à côté de ses autres réglages, sous le même droit. */
@Controller("admin")
@AdminSurface("folie_event_programme")
export class AdminSpaceChoicesController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  @Get("events/:id/spaces")
  @AgentRead("Où se tient un événement de Folie Events, et ce qui s'y tient à la même heure")
  ofEvent(
    @Param("id") id: string,
    @StaffUserId() staffUserId: string,
  ): Promise<FolieEventSpaceChoiceView> {
    return this.read({ type: "event", id }, staffUserId);
  }

  @Get("recurring-events/:id/spaces")
  @AgentRead("Où se tiennent les dates d'un événement récurrent de Folie Events")
  ofRecurring(
    @Param("id") id: string,
    @StaffUserId() staffUserId: string,
  ): Promise<FolieEventSpaceChoiceView> {
    return this.read({ type: "recurring_event", id }, staffUserId);
  }

  @Put("events/:id/spaces")
  @HttpCode(204)
  @Idempotent("pose des valeurs : rejoué, le même choix ne s'écrit ni ne se journalise")
  forEvent(
    @Param("id") id: string,
    @Body(new ZodBody(chooseSpacesSchema)) body: ChooseSpacesBody,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    return this.choose({ type: "event", id }, body, staffUserId);
  }

  @Put("recurring-events/:id/spaces")
  @HttpCode(204)
  @Idempotent("pose des valeurs : rejoué, le même choix ne s'écrit ni ne se journalise")
  forRecurring(
    @Param("id") id: string,
    @Body(new ZodBody(chooseSpacesSchema)) body: ChooseSpacesBody,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    return this.choose({ type: "recurring_event", id }, body, staffUserId);
  }

  private read(holder: SpaceHolder, staffUserId: string): Promise<FolieEventSpaceChoiceView> {
    return this.queries.execute<GetSpaceChoiceQuery, FolieEventSpaceChoiceView>(
      new GetSpaceChoiceQuery(holder, staffUserId),
    );
  }

  private async choose(
    holder: SpaceHolder,
    { spaceIds, version }: ChooseSpacesBody,
    staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<ChooseSpacesCommand, void>(
      new ChooseSpacesCommand(holder, spaceIds, version, staffUserId),
    );
  }
}
