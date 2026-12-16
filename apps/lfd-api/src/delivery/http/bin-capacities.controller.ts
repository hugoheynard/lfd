import {
  type BinCapacitiesView,
  type SetBinCapacityPayload,
  setBinCapacityPayloadSchema,
} from "@lfd/backoffice-contracts";
import { Body, Controller, Get, HttpCode, HttpStatus, Put } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AdminSurface, RequireAnyPermission } from "../../platform/auth/admin-surface.decorator.js";
import { ZodBody } from "../../platform/shared/http/zod-body.pipe.js";
import { SetBinCapacityCommand } from "../application/commands/set-bin-capacity.command.js";
import { GetBinCapacitiesQuery } from "../application/queries/get-bin-capacities.query.js";
import { Idempotent } from "../../platform/shared/http/idempotent.decorator.js";
import { AgentRead } from "../../platform/agent-reads/agent-read.decorator.js";

/**
 * **La grille des contenances** — bacs × produits (lot 4 bis, v2-2 : Q4
 * tranchée, la contenance est une donnée de la livraison). Une case à la
 * fois : `PUT` avec `units`, ou `null` pour la vider. Il n'injecte que les bus.
 */
@Controller("admin/delivery/capacities")
@AdminSurface("delivery_settings")
export class BinCapacitiesController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  @Get()
  @AgentRead(
    "La grille des contenances : combien d'unités de chaque produit tiennent dans chaque bac",
  )
  @RequireAnyPermission("delivery_settings:read", "delivery_rounds:read")
  grid(): Promise<BinCapacitiesView> {
    return this.queries.execute<GetBinCapacitiesQuery, BinCapacitiesView>(
      new GetBinCapacitiesQuery(),
    );
  }

  @Put()
  @Idempotent(
    "pose une contenance : rejouée, la valeur est déjà celle demandée et ni l'écriture ni le journal ne partent",
  )
  @HttpCode(HttpStatus.NO_CONTENT)
  async set(
    @Body(new ZodBody(setBinCapacityPayloadSchema)) payload: SetBinCapacityPayload,
  ): Promise<void> {
    await this.commands.execute<SetBinCapacityCommand, void>(new SetBinCapacityCommand(payload));
  }
}
