import {
  type SetEventContactPayload,
  setEventContactPayloadSchema,
} from "@lfd/backoffice-contracts";
import { Body, Controller, Delete, HttpCode, HttpStatus, Param, Put } from "@nestjs/common";
import { CommandBus } from "@nestjs/cqrs";

import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../platform/auth/staff.decorator.js";
import { Idempotent } from "../../../platform/shared/http/idempotent.decorator.js";
import { ZodBody } from "../../../platform/shared/http/zod-body.pipe.js";
import { RemoveEventContactCommand } from "../application/commands/remove-event-contact.command.js";
import { SetEventContactCommand } from "../application/commands/set-event-contact.command.js";

/**
 * **Le client sans compte d'un événement** — le noter, l'effacer. Il se relit
 * avec le détail de l'événement.
 */
@Controller("admin/events/:eventId/contact")
@AdminSurface("events")
export class AdminEventContactController {
  constructor(private readonly commands: CommandBus) {}

  /** Remplace le client enregistré et son règlement, s'il y en a. */
  @Put()
  @Idempotent("par nature : la requête pose l'ensemble ; rejouée, elle réécrit les mêmes valeurs")
  @HttpCode(HttpStatus.NO_CONTENT)
  async set(
    @Param("eventId") eventId: string,
    @Body(new ZodBody(setEventContactPayloadSchema)) payload: SetEventContactPayload,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<SetEventContactCommand, void>(
      new SetEventContactCommand(eventId, payload, staffUserId),
    );
  }

  @Delete()
  @Idempotent("par nature : un client déjà effacé le reste, le rejeu ne trouve rien à retirer")
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Param("eventId") eventId: string): Promise<void> {
    await this.commands.execute<RemoveEventContactCommand, void>(
      new RemoveEventContactCommand(eventId),
    );
  }
}
