import { Body, Controller, Get, HttpCode, Param, Patch, Post, Put, Query } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../../platform/auth/staff.decorator.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import { IntentKey } from "../../../../platform/shared/http/intent-key.decorator.js";
import { ZodBody, ZodQuery } from "../../../../platform/shared/http/zod-body.pipe.js";
import { CancelShipmentCommand } from "../application/cancel-shipment.js";
import { ChangeShipmentDestinationCommand } from "../application/change-shipment-destination.js";
import { ChangeShipmentDetailsCommand } from "../application/change-shipment-details.js";
import { ChangeShipmentEtaCommand } from "../application/change-shipment-eta.js";
import { DeclareShipmentLostCommand } from "../application/declare-shipment-lost.js";
import { GetShipmentQuery, type NamedShipmentView } from "../application/get-shipment.js";
import { ListShipmentsQuery } from "../application/list-shipments.js";
import { PlanShipmentCommand } from "../application/plan-shipment.js";
import { RecordShipmentArrivalCommand } from "../application/record-shipment-arrival.js";
import { RecordShipmentDepartureCommand } from "../application/record-shipment-departure.js";
import { RemoveShipmentLineCommand } from "../application/remove-shipment-line.js";
import { SetShipmentLineCommand } from "../application/set-shipment-line.js";
import type { ShipmentSummary } from "../domain/ports/shipment.reader.js";
import {
  planShipmentSchema,
  shipmentArrivalSchema,
  shipmentDepartureSchema,
  shipmentDestinationSchema,
  shipmentDetailsSchema,
  shipmentEtaSchema,
  shipmentLineSchema,
  shipmentStatusQuerySchema,
  statusesOf,
  type PlanShipmentBody,
  type ShipmentArrivalBody,
  type ShipmentDepartureBody,
  type ShipmentDestinationBody,
  type ShipmentDetailsBody,
  type ShipmentEtaBody,
  type ShipmentLineBody,
  type ShipmentStatusQuery,
} from "./shipment-payloads.js";
import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";

/**
 * **Les conteneurs de la Folie Shop** — lister, lire, prévoir, remplir,
 * corriger, constater le départ et l'arrivée, annuler, déclarer perdu
 * (`plan-stock.md`, § 4.4).
 *
 * Monté sous `/folie-shop` : `/folie-shop/admin/purchasing/shipments`. Aucun
 * frais n'y paraît : le droit est `folie_shop_purchasing`, et les frais
 * d'approche ont leur route sous `folie_shop_stock_value`.
 */
@Controller("admin/purchasing/shipments")
@AdminSurface("folie_shop_purchasing")
export class AdminShipmentsController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  /** Les conteneurs d'un état ; sans filtre, ceux qui ne sont pas encore au stock. */
  @Get()
  @AgentRead("Les conteneurs de la Folie Shop, par état")
  list(
    @Query(new ZodQuery(shipmentStatusQuerySchema)) query: ShipmentStatusQuery,
  ): Promise<readonly ShipmentSummary[]> {
    return this.queries.execute<ListShipmentsQuery, readonly ShipmentSummary[]>(
      new ListShipmentsQuery(statusesOf(query)),
    );
  }

  /** Un conteneur, ses lignes et ses cartons annoncés ; 404 s'il n'existe pas. */
  @Get(":id")
  @AgentRead("Un conteneur de la Folie Shop : ses lignes et ses cartons annoncés")
  one(@Param("id") id: string): Promise<NamedShipmentView> {
    return this.queries.execute<GetShipmentQuery, NamedShipmentView>(new GetShipmentQuery(id));
  }

  @Post()
  async plan(
    @Body(new ZodBody(planShipmentSchema)) body: PlanShipmentBody,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<{ readonly id: string }> {
    const id = await this.commands.execute<PlanShipmentCommand, string>(
      new PlanShipmentCommand(body, staffUserId, intentKey),
    );
    return { id };
  }

  @Patch(":id/details")
  @HttpCode(204)
  @Idempotent("pose un état : les mêmes valeurs renvoyées ne s'écrivent pas")
  async changeDetails(
    @Param("id") id: string,
    @Body(new ZodBody(shipmentDetailsSchema)) body: ShipmentDetailsBody,
  ): Promise<void> {
    await this.commands.execute<ChangeShipmentDetailsCommand, void>(
      new ChangeShipmentDetailsCommand(id, body.reference, body.carrier),
    );
  }

  @Patch(":id/destination")
  @HttpCode(204)
  @Idempotent("pose un état : la même destination renvoyée ne s'écrit pas")
  async changeDestination(
    @Param("id") id: string,
    @Body(new ZodBody(shipmentDestinationSchema)) body: ShipmentDestinationBody,
  ): Promise<void> {
    await this.commands.execute<ChangeShipmentDestinationCommand, void>(
      new ChangeShipmentDestinationCommand(id, body.destinationLocationId),
    );
  }

  @Patch(":id/expected-arrival")
  @HttpCode(204)
  @Idempotent("pose un état : la même date renvoyée ne s'écrit pas")
  async changeExpectedArrival(
    @Param("id") id: string,
    @Body(new ZodBody(shipmentEtaSchema)) body: ShipmentEtaBody,
  ): Promise<void> {
    await this.commands.execute<ChangeShipmentEtaCommand, void>(
      new ChangeShipmentEtaCommand(id, body.expectedArrivalOn),
    );
  }

  /** Les pièces d'un article de commande dans ce conteneur. */
  @Put(":id/lines/:orderItemId")
  @HttpCode(204)
  @Idempotent("pose un état : la même quantité renvoyée ne s'écrit pas")
  async setLine(
    @Param("id") id: string,
    @Param("orderItemId") orderItemId: string,
    @Body(new ZodBody(shipmentLineSchema)) body: ShipmentLineBody,
  ): Promise<void> {
    await this.commands.execute<SetShipmentLineCommand, void>(
      new SetShipmentLineCommand(id, orderItemId, body.pieces),
    );
  }

  @Post(":id/lines/:orderItemId/remove")
  @HttpCode(204)
  @Idempotent("par existence : rejoué, le retrait bute sur la ligne qu'il a retirée (404)")
  async removeLine(
    @Param("id") id: string,
    @Param("orderItemId") orderItemId: string,
  ): Promise<void> {
    await this.commands.execute<RemoveShipmentLineCommand, void>(
      new RemoveShipmentLineCommand(id, orderItemId),
    );
  }

  @Post(":id/depart")
  @HttpCode(204)
  @Idempotent("pose un état : le même jour de départ renvoyé ne s'écrit pas")
  async depart(
    @Param("id") id: string,
    @Body(new ZodBody(shipmentDepartureSchema)) body: ShipmentDepartureBody,
  ): Promise<void> {
    await this.commands.execute<RecordShipmentDepartureCommand, void>(
      new RecordShipmentDepartureCommand(id, body.departedOn),
    );
  }

  @Post(":id/arrive")
  @HttpCode(204)
  @Idempotent("pose un état : le même jour d'arrivée renvoyé ne s'écrit pas")
  async arrive(
    @Param("id") id: string,
    @Body(new ZodBody(shipmentArrivalSchema)) body: ShipmentArrivalBody,
  ): Promise<void> {
    await this.commands.execute<RecordShipmentArrivalCommand, void>(
      new RecordShipmentArrivalCommand(id, body.arrivedOn),
    );
  }

  @Post(":id/cancel")
  @HttpCode(204)
  @Idempotent("pose un état : annuler un conteneur annulé ne fait rien")
  async cancel(@Param("id") id: string): Promise<void> {
    await this.commands.execute<CancelShipmentCommand, void>(new CancelShipmentCommand(id));
  }

  @Post(":id/lost")
  @HttpCode(204)
  @Idempotent("pose un état : déclarer perdu un conteneur perdu ne fait rien")
  async declareLost(@Param("id") id: string): Promise<void> {
    await this.commands.execute<DeclareShipmentLostCommand, void>(
      new DeclareShipmentLostCommand(id),
    );
  }
}
