import { type CreatedIdResponse } from "@lfd/contracts";
import {
  type PurchaseScenarioListQuery,
  purchaseScenarioListQuerySchema,
  type PurchaseScenariosView,
  type PurchaseScenarioView,
  type SavePurchaseScenarioPayload,
  savePurchaseScenarioPayloadSchema,
} from "@lfd/backoffice-contracts";
import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  Query,
} from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AdminSurface } from "../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../platform/auth/staff.decorator.js";
import { ZodBody, ZodQuery } from "../../platform/shared/http/zod-body.pipe.js";
import { ArchivePurchaseScenarioCommand } from "../application/commands/archive-purchase-scenario.command.js";
import { ReactivatePurchaseScenarioCommand } from "../application/commands/reactivate-purchase-scenario.command.js";
import { RecordPurchaseScenarioCommand } from "../application/commands/record-purchase-scenario.command.js";
import { ReplacePurchaseScenarioCommand } from "../application/commands/replace-purchase-scenario.command.js";
import { GetPurchaseScenarioQuery } from "../application/queries/get-purchase-scenario.query.js";
import { ListPurchaseScenariosQuery } from "../application/queries/list-purchase-scenarios.query.js";
import { Idempotent } from "../../platform/shared/http/idempotent.decorator.js";
import { AgentRead } from "../../platform/agent-reads/agent-read.decorator.js";

/**
 * **Les scénarios d'achat** — Livraison → Assistant d'achat → Tableau
 * (`documentation/livraisons/chargement/plan-bibliotheque-d-achat.md`, B-D5, lot B3).
 *
 * Les droits du simulateur (B-D6) : lire sous `delivery_rounds:read`, écrire
 * sous `delivery_rounds:write` — le verbe HTTP dit l'action, et il ne ment sur
 * aucune route ici. Relancer le tableau n'est pas ici : l'écran envoie la
 * sélection relue au `POST …/tableau` existant. Il n'injecte que les bus.
 */
@Controller("admin/delivery/purchase-assistant/scenarios")
@AdminSurface("delivery_rounds")
export class PurchaseScenariosController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  /** `?archives=inclure` rend aussi les archivés. */
  @Get()
  @AgentRead("Les scénarios d'achat de véhicules et de bacs enregistrés")
  list(
    @Query(new ZodQuery(purchaseScenarioListQuerySchema)) query: PurchaseScenarioListQuery,
  ): Promise<PurchaseScenariosView> {
    return this.queries.execute<ListPurchaseScenariosQuery, PurchaseScenariosView>(
      new ListPurchaseScenariosQuery(query.archives === "inclure"),
    );
  }

  /**
   * Un scénario rouvert : un élément archivé ou disparu est NOMMÉ dans
   * `issues`, il n'empêche pas d'ouvrir ; un contenu illisible rend un 409.
   */
  @Get(":id")
  @AgentRead("Un scénario d'achat de véhicules et de bacs, avec ses éléments introuvables")
  read(@Param("id") id: string): Promise<PurchaseScenarioView> {
    return this.queries.execute<GetPurchaseScenarioQuery, PurchaseScenarioView>(
      new GetPurchaseScenarioQuery(id),
    );
  }

  @Post()
  @Idempotent(
    "par unicité : le nom d'un scénario en cours est unique ; rejoué, l'enregistrement est refusé (409 PurchaseScenarioNameTakenError) avant toute écriture",
  )
  @HttpCode(HttpStatus.CREATED)
  async record(
    @Body(new ZodBody(savePurchaseScenarioPayloadSchema)) payload: SavePurchaseScenarioPayload,
    @StaffUserId() staffUserId: string,
  ): Promise<CreatedIdResponse> {
    const id = await this.commands.execute<RecordPurchaseScenarioCommand, string>(
      new RecordPurchaseScenarioCommand(payload, staffUserId),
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
    @Body(new ZodBody(savePurchaseScenarioPayloadSchema)) payload: SavePurchaseScenarioPayload,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<ReplacePurchaseScenarioCommand, void>(
      new ReplacePurchaseScenarioCommand(id, payload, staffUserId),
    );
  }

  @Post(":id/archive")
  @Idempotent(
    "transition : rejouée sur un scénario archivé, l'agrégat refuse (409 PurchaseScenarioAlreadyArchivedError) avant toute écriture",
  )
  @HttpCode(HttpStatus.NO_CONTENT)
  async archive(@Param("id") id: string, @StaffUserId() staffUserId: string): Promise<void> {
    await this.commands.execute<ArchivePurchaseScenarioCommand, void>(
      new ArchivePurchaseScenarioCommand(id, staffUserId),
    );
  }

  @Post(":id/reactivate")
  @Idempotent(
    "transition : rejouée sur un scénario en service, l'agrégat refuse (409 PurchaseScenarioNotArchivedError) avant toute écriture",
  )
  @HttpCode(HttpStatus.NO_CONTENT)
  async reactivate(@Param("id") id: string, @StaffUserId() staffUserId: string): Promise<void> {
    await this.commands.execute<ReactivatePurchaseScenarioCommand, void>(
      new ReactivatePurchaseScenarioCommand(id, staffUserId),
    );
  }
}
