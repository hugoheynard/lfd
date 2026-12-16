import {
  type DeparturePayload,
  departurePayloadSchema,
  type DepartureView,
} from "@lfd/backoffice-contracts";
import { Body, Controller, Get, HttpCode, HttpStatus, Put } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AdminSurface, RequireAnyPermission } from "../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../platform/auth/staff.decorator.js";
import { ZodBody } from "../../platform/shared/http/zod-body.pipe.js";
import { ChooseDepartureCommand } from "../application/commands/choose-departure.command.js";
import { GetDepartureQuery } from "../application/queries/get-departure.query.js";
import { Idempotent } from "../../platform/shared/http/idempotent.decorator.js";
import { AgentRead } from "../../platform/agent-reads/agent-read.decorator.js";

/**
 * **D'où partent les tournées** — un point de retrait, référencé
 * (`plan-preparation-de-tournee.md`, Q9). Sous `delivery_settings`, comme la
 * flotte. Il n'injecte que les bus.
 */
@Controller("admin/delivery/departure")
@AdminSurface("delivery_settings")
export class DepartureController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  /**
   * La lecture s'ouvre aussi à qui lit les tournées (Q10 « A ») : préparer un
   * départ demande de voir ce réglage, jamais de le modifier.
   */
  @Get()
  @AgentRead("Le point de départ des tournées")
  @RequireAnyPermission("delivery_settings:read", "delivery_rounds:read")
  read(): Promise<DepartureView> {
    return this.queries.execute<GetDepartureQuery, DepartureView>(new GetDepartureQuery());
  }

  @Put()
  @Idempotent(
    "pose le point de départ : rejoué sur le point déjà choisi, ni écriture ni fait ne partent",
  )
  @HttpCode(HttpStatus.NO_CONTENT)
  async choose(
    @Body(new ZodBody(departurePayloadSchema)) payload: DeparturePayload,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<ChooseDepartureCommand, void>(
      new ChooseDepartureCommand(payload.pickupAddressId, staffUserId),
    );
  }
}
