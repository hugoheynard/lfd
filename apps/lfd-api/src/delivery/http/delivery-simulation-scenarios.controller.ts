import { type CreatedIdResponse } from "@lfd/contracts";
import {
  type DeliverySimulationScenarioSummaryView,
  type DeliverySimulationScenarioView,
  type SaveDeliverySimulationScenarioPayload,
  saveDeliverySimulationScenarioPayloadSchema,
} from "@lfd/backoffice-contracts";
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Put } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AdminSurface } from "../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../platform/auth/staff.decorator.js";
import { IntentKey } from "../../platform/shared/http/intent-key.decorator.js";
import { ZodBody } from "../../platform/shared/http/zod-body.pipe.js";
import { ArchiveSimulationScenarioCommand } from "../application/commands/archive-simulation-scenario.command.js";
import { DuplicateSimulationScenarioCommand } from "../application/commands/duplicate-simulation-scenario.command.js";
import { RecordSimulationScenarioCommand } from "../application/commands/record-simulation-scenario.command.js";
import { ReplaceSimulationScenarioCommand } from "../application/commands/replace-simulation-scenario.command.js";
import { GetSimulationScenarioQuery } from "../application/queries/get-simulation-scenario.query.js";
import { ListSimulationScenariosQuery } from "../application/queries/list-simulation-scenarios.query.js";
import { Idempotent } from "../../platform/shared/http/idempotent.decorator.js";
import { AgentRead } from "../../platform/agent-reads/agent-read.decorator.js";

/**
 * **Les scénarios du simulateur** — Livraison → Simulateur
 * (`plan-preparation-de-tournee.md`, lot 9, L9-C7). Lire sous
 * `delivery_rounds:read`, écrire sous `delivery_rounds:write` : le verbe HTTP
 * dit l'action, et il ne ment sur aucune route ici. Il n'injecte que les bus.
 */
@Controller("admin/delivery/simulator/scenarios")
@AdminSurface("delivery_rounds")
export class DeliverySimulationScenariosController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  @Get()
  @AgentRead("Les scénarios enregistrés du simulateur de tournée")
  list(): Promise<readonly DeliverySimulationScenarioSummaryView[]> {
    return this.queries.execute<
      ListSimulationScenariosQuery,
      readonly DeliverySimulationScenarioSummaryView[]
    >(new ListSimulationScenariosQuery());
  }

  /** Un scénario qui ne se relit plus rend un 409 qui le nomme, jamais une 500. */
  @Get(":id")
  @AgentRead("Un scénario du simulateur de tournée")
  read(@Param("id") id: string): Promise<DeliverySimulationScenarioView> {
    return this.queries.execute<GetSimulationScenarioQuery, DeliverySimulationScenarioView>(
      new GetSimulationScenarioQuery(id),
    );
  }

  @Post()
  @Idempotent(
    "par unicité : le nom d'un scénario vivant est unique ; rejoué, l'enregistrement est refusé (409 SimulationScenarioNameTakenError) avant toute écriture",
  )
  @HttpCode(HttpStatus.CREATED)
  async record(
    @Body(new ZodBody(saveDeliverySimulationScenarioPayloadSchema))
    payload: SaveDeliverySimulationScenarioPayload,
    @StaffUserId() staffUserId: string,
  ): Promise<CreatedIdResponse> {
    const id = await this.commands.execute<RecordSimulationScenarioCommand, string>(
      new RecordSimulationScenarioCommand(payload, staffUserId),
    );
    return { id };
  }

  @Put(":id")
  @Idempotent(
    "pose le nom et le contenu : rejoué, rien ne change et ni écriture ni fait ne partent",
  )
  @HttpCode(HttpStatus.NO_CONTENT)
  async replace(
    @Param("id") id: string,
    @Body(new ZodBody(saveDeliverySimulationScenarioPayloadSchema))
    payload: SaveDeliverySimulationScenarioPayload,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<ReplaceSimulationScenarioCommand, void>(
      new ReplaceSimulationScenarioCommand(id, payload, staffUserId),
    );
  }

  /** Une copie neuve : la clé d'intention de l'écran (obligatoire) fait qu'un double clic n'en fait qu'une. */
  @Post(":id/duplicate")
  @HttpCode(HttpStatus.CREATED)
  async duplicate(
    @Param("id") id: string,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<CreatedIdResponse> {
    const copyId = await this.commands.execute<DuplicateSimulationScenarioCommand, string>(
      new DuplicateSimulationScenarioCommand(id, staffUserId, intentKey),
    );
    return { id: copyId };
  }

  @Post(":id/archive")
  @Idempotent(
    "transition : rejouée sur un scénario archivé, l'agrégat refuse (409 SimulationScenarioAlreadyArchivedError) avant toute écriture",
  )
  @HttpCode(HttpStatus.NO_CONTENT)
  async archive(@Param("id") id: string, @StaffUserId() staffUserId: string): Promise<void> {
    await this.commands.execute<ArchiveSimulationScenarioCommand, void>(
      new ArchiveSimulationScenarioCommand(id, staffUserId),
    );
  }
}
