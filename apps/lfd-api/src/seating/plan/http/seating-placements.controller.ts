import { Body, Controller, HttpCode, Param, Post, Put } from "@nestjs/common";
import { CommandBus } from "@nestjs/cqrs";

import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../platform/auth/staff.decorator.js";
import { Idempotent } from "../../../platform/shared/http/idempotent.decorator.js";
import { IntentKey } from "../../../platform/shared/http/intent-key.decorator.js";
import { ZodBody } from "../../../platform/shared/http/zod-body.pipe.js";
import { DecidePartyRequestCommand } from "../../joining/application/decide-party-request.js";
import { DetachSeatingBookingCommand } from "../application/detach-booking.js";
import { FormSeatingPartyCommand } from "../application/form-party.js";
import { LockSeatingPartyCommand } from "../application/lock-party.js";
import { MoveSeatingGuestCommand } from "../application/move-guest.js";
import { PlaceSeatingBookingsCommand } from "../application/place-bookings.js";
import { ReleaseSeatingBookingsCommand } from "../application/release-bookings.js";
import {
  decidePartyRequestSchema,
  detachBookingSchema,
  formPartySchema,
  lockPartySchema,
  moveGuestSchema,
  placeBookingsSchema,
  releaseBookingsSchema,
  type DecidePartyRequestBody,
  type DetachBookingBody,
  type FormPartyBody,
  type LockPartyBody,
  type MoveGuestBody,
  type PlaceBookingsBody,
  type ReleaseBookingsBody,
} from "./plan-payloads.js";

/**
 * Qui s'assoit où, et avec qui. On envoie un GESTE, jamais le plan entier : le
 * verrou de la ligne range deux gestes simultanés, aucune version n'est demandée.
 */
@Controller("plans/:type/:id")
@AdminSurface("seating_plans")
export class SeatingPlacementsController {
  constructor(private readonly commands: CommandBus) {}

  @Post("placements")
  @HttpCode(204)
  @Idempotent("pose des places : rejoué, chacun est déjà à la sienne")
  async place(
    @Param("type") type: string,
    @Param("id") id: string,
    @Body(new ZodBody(placeBookingsSchema))
    { bookingRefs, tableIds, sectionNumber }: PlaceBookingsBody,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<PlaceSeatingBookingsCommand, void>(
      new PlaceSeatingBookingsCommand(
        { subject: { type, id }, staffUserId },
        bookingRefs,
        tableIds,
        sectionNumber,
      ),
    );
  }

  @Post("guest-moves")
  @HttpCode(204)
  @Idempotent("pose une place : rejoué, le convive y est déjà")
  async moveGuest(
    @Param("type") type: string,
    @Param("id") id: string,
    @Body(new ZodBody(moveGuestSchema)) { guestRef, tableId, seatNumber }: MoveGuestBody,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<MoveSeatingGuestCommand, void>(
      new MoveSeatingGuestCommand(
        { subject: { type, id }, staffUserId },
        guestRef,
        tableId,
        seatNumber,
      ),
    );
  }

  @Post("releases")
  @HttpCode(204)
  @Idempotent("rend des places : rejoué, il n'y en a plus à rendre")
  async release(
    @Param("type") type: string,
    @Param("id") id: string,
    @Body(new ZodBody(releaseBookingsSchema)) { bookingRefs }: ReleaseBookingsBody,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<ReleaseSeatingBookingsCommand, void>(
      new ReleaseSeatingBookingsCommand({ subject: { type, id }, staffUserId }, bookingRefs),
    );
  }

  @Post("parties")
  async formParty(
    @Param("type") type: string,
    @Param("id") id: string,
    @Body(new ZodBody(formPartySchema)) { bookingRefs }: FormPartyBody,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<{ readonly id: string }> {
    const partyId = await this.commands.execute<FormSeatingPartyCommand, string>(
      new FormSeatingPartyCommand({ subject: { type, id }, staffUserId }, bookingRefs, intentKey),
    );
    return { id: partyId };
  }

  @Put("parties/:partyId/lock")
  @HttpCode(204)
  @Idempotent("pose un état : déjà ainsi, rien ne s'écrit")
  async lock(
    @Param("type") type: string,
    @Param("id") id: string,
    @Param("partyId") partyId: string,
    @Body(new ZodBody(lockPartySchema)) { locked }: LockPartyBody,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<LockSeatingPartyCommand, void>(
      new LockSeatingPartyCommand({ subject: { type, id }, staffUserId }, partyId, locked),
    );
  }

  @Post("parties/:partyId/detachments")
  @HttpCode(204)
  @Idempotent("sort une réservation : déjà sortie, rien ne s'écrit")
  async detach(
    @Param("type") type: string,
    @Param("id") id: string,
    @Param("partyId") partyId: string,
    @Body(new ZodBody(detachBookingSchema)) { bookingRef }: DetachBookingBody,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<DetachSeatingBookingCommand, void>(
      new DetachSeatingBookingCommand({ subject: { type, id }, staffUserId }, partyId, bookingRef),
    );
  }

  /** Répond à un client qui veut rejoindre une tablée ; accepter ne déplace personne. */
  @Put("requests/:requestId")
  @HttpCode(204)
  @Idempotent("pose une issue : la même réponse, rejouée, ne s'écrit pas")
  async decide(
    @Param("type") type: string,
    @Param("id") id: string,
    @Param("requestId") requestId: string,
    @Body(new ZodBody(decidePartyRequestSchema)) { accepted }: DecidePartyRequestBody,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<DecidePartyRequestCommand, void>(
      new DecidePartyRequestCommand({ subject: { type, id }, staffUserId }, requestId, accepted),
    );
  }
}
