import {
  type EventOrderCreated,
  type EventOrderPayload,
  eventOrderPayloadSchema,
  type SetEventOrderLinesPayload,
  setEventOrderLinesPayloadSchema,
} from "@lfd/backoffice-contracts";
import { Body, Controller, Delete, HttpCode, HttpStatus, Param, Post, Put } from "@nestjs/common";
import { CommandBus } from "@nestjs/cqrs";

import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../platform/auth/staff.decorator.js";
import { Idempotent } from "../../../platform/shared/http/idempotent.decorator.js";
import { IntentKey } from "../../../platform/shared/http/intent-key.decorator.js";
import { ZodBody } from "../../../platform/shared/http/zod-body.pipe.js";
import { AddEventOrderCommand } from "../application/commands/add-event-order.command.js";
import { ArchiveEventOrderCommand } from "../application/commands/archive-event-order.command.js";
import { ReviseEventOrderCommand } from "../application/commands/revise-event-order.command.js";
import { SetEventOrderLinesCommand } from "../application/commands/set-event-order-lines.command.js";

/**
 * **Les commandes d'un événement** — ajouter, modifier, retirer, et leurs lignes
 * (`documentation/evenements/les-evenements.md`, § 8). La liste est servie avec
 * le détail de l'événement.
 */
@Controller("admin/events/:eventId/orders")
@AdminSurface("events")
export class AdminEventOrdersController {
  constructor(private readonly commands: CommandBus) {}

  /** Une clé d'intention par ajout : un double clic n'en crée qu'une. */
  @Post()
  @HttpCode(HttpStatus.CREATED)
  async add(
    @Param("eventId") eventId: string,
    @Body(new ZodBody(eventOrderPayloadSchema)) payload: EventOrderPayload,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<EventOrderCreated> {
    const id = await this.commands.execute<AddEventOrderCommand, string>(
      new AddEventOrderCommand(eventId, payload, staffUserId, intentKey),
    );
    return { id };
  }

  @Put(":orderId")
  @Idempotent("par nature : la requête pose l'ensemble ; rejouée, elle réécrit les mêmes valeurs")
  @HttpCode(HttpStatus.NO_CONTENT)
  async revise(
    @Param("eventId") eventId: string,
    @Param("orderId") orderId: string,
    @Body(new ZodBody(eventOrderPayloadSchema)) payload: EventOrderPayload,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<ReviseEventOrderCommand, void>(
      new ReviseEventOrderCommand(eventId, orderId, payload, staffUserId),
    );
  }

  /**
   * Enregistre les lignes d'un bloc, dans l'ordre. Une clé d'intention par
   * enregistrement : un envoi rejoué rend son succès, alors que sa révision est
   * dépassée. `409` : quelqu'un a enregistré entre-temps.
   */
  @Put(":orderId/lines")
  @HttpCode(HttpStatus.NO_CONTENT)
  async setLines(
    @Param("eventId") eventId: string,
    @Param("orderId") orderId: string,
    @Body(new ZodBody(setEventOrderLinesPayloadSchema)) payload: SetEventOrderLinesPayload,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<void> {
    await this.commands.execute<SetEventOrderLinesCommand, void>(
      new SetEventOrderLinesCommand(
        eventId,
        orderId,
        payload.expectedRevision,
        payload.lines,
        staffUserId,
        intentKey,
      ),
    );
  }

  @Delete(":orderId")
  @Idempotent("par nature : une commande déjà retirée garde son premier instant de retrait")
  @HttpCode(HttpStatus.NO_CONTENT)
  async archive(
    @Param("eventId") eventId: string,
    @Param("orderId") orderId: string,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<ArchiveEventOrderCommand, void>(
      new ArchiveEventOrderCommand(eventId, orderId, staffUserId),
    );
  }
}
