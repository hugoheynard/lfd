import {
  type DeliveryZoneWindowsPayload,
  deliveryZoneWindowsPayloadSchema,
  type DeliveryZoneWindowsView,
} from "@lfd/contracts";
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Put } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import { Idempotent } from "../../../platform/shared/http/idempotent.decorator.js";
import { ZodBody } from "../../../platform/shared/http/zod-body.pipe.js";
import { GetDeliveryZoneWindowsQuery } from "../application/get-delivery-zone-windows.query.js";
import { SaveDeliveryZoneWindowsCommand } from "../application/save-delivery-zone-windows.command.js";

/**
 * La grille de **fenêtres de livraison** d'une zone (plan
 * `documentation/livraisons/plan-fenetres-par-zone.md`, § 3.5) : la source
 * — du commercial ou générées — et les règles. Périmètre `delivery_fee`,
 * celui que le plan nomme.
 */
@Controller("admin/delivery-zones")
@AdminSurface("delivery_fee")
export class AdminDeliveryZoneWindowsController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  @Get(":id/windows")
  windows(@Param("id") id: string): Promise<DeliveryZoneWindowsView> {
    return this.queries.execute<GetDeliveryZoneWindowsQuery, DeliveryZoneWindowsView>(
      new GetDeliveryZoneWindowsQuery(id),
    );
  }

  /** Enregistre la grille en bloc : le chevauchement se juge sur l'ensemble. */
  @Put(":id/windows")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "remplace la grille en bloc : rejouée, la même requête trouve la grille identique (DeliveryZoneSchedule.replace rend false) et rien n'est écrit",
  )
  async save(
    @Param("id") id: string,
    @Body(new ZodBody(deliveryZoneWindowsPayloadSchema)) payload: DeliveryZoneWindowsPayload,
  ): Promise<void> {
    await this.commands.execute<SaveDeliveryZoneWindowsCommand, void>(
      new SaveDeliveryZoneWindowsCommand(id, payload),
    );
  }
}
