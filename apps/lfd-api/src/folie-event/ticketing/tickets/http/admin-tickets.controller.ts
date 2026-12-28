import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  UseInterceptors,
} from "@nestjs/common";
import { CommandBus } from "@nestjs/cqrs";

import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../platform/auth/staff.decorator.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import { ZodBody } from "../../../../platform/shared/http/zod-body.pipe.js";
import { TicketingKeysMissingInterceptor } from "../../keys/http/keys-missing.interceptor.js";
import { cancelTicketSchema, type CancelTicketBody } from "../../offers/http/offer-payloads.js";
import { AttributeTicketCommand } from "../application/attribute-ticket.js";
import { CancelTicketByTeamCommand } from "../application/cancel-ticket-by-team.js";
import { attributeTicketSchema, type AttributeTicketBody } from "./attendee-payloads.js";

/**
 * Les billets, vus par l'équipe (`plan-e2.md`, § 8.2), sous
 * `/folie-event/admin/tickets` : le droit des inscrits, et le mur entre
 * sociétés — un billet d'une autre société répond 404.
 */
@Controller("admin/tickets")
@AdminSurface("folie_event_guests")
@UseInterceptors(TicketingKeysMissingInterceptor)
export class AdminTicketsController {
  constructor(private readonly commands: CommandBus) {}

  /** Annuler un billet, avec un motif ; la séance commencée, la place ne revient pas. */
  @Post(":id/cancel")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "par nature : un billet déjà annulé ne change plus (UPDATE … WHERE state = 'valid'), et seule la ligne réellement annulée rend sa place",
  )
  async cancel(
    @Param("id") id: string,
    @Body(new ZodBody(cancelTicketSchema)) body: CancelTicketBody,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<CancelTicketByTeamCommand, void>(
      new CancelTicketByTeamCommand(id, body.reason, staffUserId),
    );
  }

  /**
   * Dire qui vient avec un billet, ou retirer l'attribution (`attendee: null`) ;
   * `samePerson` corrige le nom de la personne déjà attribuée.
   */
  @Put(":id/attendee")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent("pose une valeur : rejouée, la même personne ne s'écrit ni ne se journalise")
  async attribute(
    @Param("id") id: string,
    @Body(new ZodBody(attributeTicketSchema)) body: AttributeTicketBody,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<AttributeTicketCommand, void>(
      new AttributeTicketCommand(id, body.attendee, staffUserId, body.samePerson),
    );
  }
}
