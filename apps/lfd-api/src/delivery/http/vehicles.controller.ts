import { type CreatedIdResponse } from "@lfd/contracts";
import {
  type VehiclePayload,
  vehiclePayloadSchema,
  type VehiclesView,
} from "@lfd/backoffice-contracts";
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Put } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AdminSurface, RequireAnyPermission } from "../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../platform/auth/staff.decorator.js";
import { IntentKey } from "../../platform/shared/http/intent-key.decorator.js";
import { ZodBody } from "../../platform/shared/http/zod-body.pipe.js";
import { AddVehicleCommand } from "../application/commands/add-vehicle.command.js";
import { CorrectVehicleCommand } from "../application/commands/correct-vehicle.command.js";
import { ReactivateVehicleCommand } from "../application/commands/reactivate-vehicle.command.js";
import { RetireVehicleCommand } from "../application/commands/retire-vehicle.command.js";
import { ListVehiclesQuery } from "../application/queries/list-vehicles.query.js";
import { Idempotent } from "../../platform/shared/http/idempotent.decorator.js";
import { AgentRead } from "../../platform/agent-reads/agent-read.decorator.js";

/**
 * **La flotte** — Livraison → Véhicules
 * (`documentation/livraisons/tournees/plan-preparation-de-tournee.md`, lot 2a).
 *
 * Sous `delivery_settings` : la lecture (`GET`) pour qui prépare les départs,
 * l'écriture pour qui règle la flotte. Retirer et réactiver sont des `POST`
 * nommés — des gestes, pas une colonne qu'on écrit. Il n'injecte que les bus.
 */
@Controller("admin/delivery/vehicles")
@AdminSurface("delivery_settings")
export class VehiclesController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  /**
   * La lecture s'ouvre aussi à qui lit les tournées (Q10 « A ») : préparer un
   * départ demande de voir ce réglage, jamais de le modifier.
   */
  @Get()
  @AgentRead("Les véhicules de livraison et leurs caractéristiques")
  @RequireAnyPermission("delivery_settings:read", "delivery_rounds:read")
  list(): Promise<VehiclesView> {
    return this.queries.execute<ListVehiclesQuery, VehiclesView>(new ListVehiclesQuery());
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async add(
    @Body(new ZodBody(vehiclePayloadSchema)) payload: VehiclePayload,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<CreatedIdResponse> {
    const id = await this.commands.execute<AddVehicleCommand, string>(
      new AddVehicleCommand(payload, staffUserId, intentKey),
    );
    return { id };
  }

  @Put(":id")
  @Idempotent("pose la fiche entière : rejouée, rien ne change et ni écriture ni fait ne partent")
  @HttpCode(HttpStatus.NO_CONTENT)
  async correct(
    @Param("id") id: string,
    @Body(new ZodBody(vehiclePayloadSchema)) payload: VehiclePayload,
  ): Promise<void> {
    await this.commands.execute<CorrectVehicleCommand, void>(
      new CorrectVehicleCommand(id, payload),
    );
  }

  @Post(":id/retirement")
  @Idempotent(
    "transition : rejouée sur un véhicule retiré, l'agrégat refuse (409 VehicleAlreadyRetiredError) avant toute écriture",
  )
  @HttpCode(HttpStatus.NO_CONTENT)
  async retire(@Param("id") id: string): Promise<void> {
    await this.commands.execute<RetireVehicleCommand, void>(new RetireVehicleCommand(id));
  }

  @Post(":id/reactivation")
  @Idempotent(
    "transition : rejouée sur un véhicule en service, l'agrégat refuse (409 VehicleNotRetiredError) avant toute écriture",
  )
  @HttpCode(HttpStatus.NO_CONTENT)
  async reactivate(@Param("id") id: string): Promise<void> {
    await this.commands.execute<ReactivateVehicleCommand, void>(new ReactivateVehicleCommand(id));
  }
}
