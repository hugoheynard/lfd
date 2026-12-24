import { Body, Controller, HttpCode, Param, Put } from "@nestjs/common";
import { CommandBus } from "@nestjs/cqrs";

import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../platform/auth/staff.decorator.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import { ZodBody } from "../../../../platform/shared/http/zod-body.pipe.js";
import { SetEventFeaturedCommand } from "../application/set-event-featured.js";
import { SetEventSoldOutCommand } from "../application/set-event-sold-out.js";
import { SetEventSibilCommand } from "../application/set-event-sibil.js";
import { SetPartnerLogosCommand } from "../application/set-partner-logos.js";
import {
  featuredSchema,
  soldOutSchema,
  partnerLogosSchema,
  sibilSchema,
  type FeaturedBody,
  type SoldOutBody,
  type PartnerLogosBody,
  type SibilBody,
} from "./event-declaration-payloads.js";

/**
 * Ce qu'un événement déclare de lui : s'il relève de SIBIL (`plan-e5.md`, § 12.2 q14), les
 * partenaires qu'il affiche,
 * s'il est mis en avant pour l'équipe, et s'il est complet. Adresse : `/folie-event/admin/events`.
 */
@Controller("admin/events")
@AdminSurface("folie_event_programme")
export class AdminEventDeclarationsController {
  constructor(private readonly commands: CommandBus) {}

  /** L'événement relève-t-il de la déclaration de billetterie au ministère de la Culture ? */
  @Put(":id/sibil")
  @HttpCode(204)
  @Idempotent("pose une valeur : rejouée, le même réglage ne s'écrit ni ne se journalise")
  async setSibil(
    @Param("id") id: string,
    @Body(new ZodBody(sibilSchema)) body: SibilBody,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<SetEventSibilCommand, void>(
      new SetEventSibilCommand(id, body.reportsToSibil, body.version, staffUserId),
    );
  }

  /** L'événement prend-il la grande affiche de « La semaine » ? */
  @Put(":id/featured")
  @HttpCode(204)
  @Idempotent("pose une valeur : rejouée, le même réglage ne s'écrit ni ne se journalise")
  async setFeatured(
    @Param("id") id: string,
    @Body(new ZodBody(featuredSchema)) body: FeaturedBody,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<SetEventFeaturedCommand, void>(
      new SetEventFeaturedCommand(id, body.featured, body.version, staffUserId),
    );
  }

  /** Complet pour le public, même s'il reste des places ? */
  @Put(":id/sold-out")
  @HttpCode(204)
  @Idempotent("pose une valeur : rejouée, le même réglage ne s'écrit ni ne se journalise")
  async setSoldOut(
    @Param("id") id: string,
    @Body(new ZodBody(soldOutSchema)) body: SoldOutBody,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<SetEventSoldOutCommand, void>(
      new SetEventSoldOutCommand(id, body.soldOut, body.version, staffUserId),
    );
  }

  /** Les partenaires affichés sur la page et avec les billets, dans l'ordre. */
  @Put(":id/partner-logos")
  @HttpCode(204)
  @Idempotent("pose une liste : rejouée, la même liste ne s'écrit ni ne se journalise")
  async setPartnerLogos(
    @Param("id") id: string,
    @Body(new ZodBody(partnerLogosSchema)) body: PartnerLogosBody,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<SetPartnerLogosCommand, void>(
      new SetPartnerLogosCommand(id, body.partnerLogos, body.version, staffUserId),
    );
  }
}
