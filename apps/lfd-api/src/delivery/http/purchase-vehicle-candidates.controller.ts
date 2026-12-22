import { type CreatedIdResponse } from "@lfd/contracts";
import {
  type PurchaseVehicleCandidatePayload,
  purchaseVehicleCandidatePayloadSchema,
  type PurchaseLibraryListQuery,
  purchaseLibraryListQuerySchema,
  type PurchaseVehicleCandidatesView,
  type VehiclePayload,
  vehiclePayloadSchema,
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

import {
  AdminSurface,
  RequireAlsoPermission,
} from "../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../platform/auth/staff.decorator.js";
import { IntentKey } from "../../platform/shared/http/intent-key.decorator.js";
import { ZodBody, ZodQuery } from "../../platform/shared/http/zod-body.pipe.js";
import { AddPurchaseVehicleCandidateToFleetCommand } from "../application/commands/add-purchase-vehicle-candidate-to-fleet.command.js";
import { ArchivePurchaseVehicleCandidateCommand } from "../application/commands/archive-purchase-vehicle-candidate.command.js";
import { CorrectPurchaseVehicleCandidateCommand } from "../application/commands/correct-purchase-vehicle-candidate.command.js";
import { DeclarePurchaseVehicleCandidateCommand } from "../application/commands/declare-purchase-vehicle-candidate.command.js";
import { ReactivatePurchaseVehicleCandidateCommand } from "../application/commands/reactivate-purchase-vehicle-candidate.command.js";
import { ListPurchaseVehicleCandidatesQuery } from "../application/queries/list-purchase-vehicle-candidates.query.js";
import { Idempotent } from "../../platform/shared/http/idempotent.decorator.js";
import { AgentRead } from "../../platform/agent-reads/agent-read.decorator.js";

/**
 * **La bibliothèque d'achat, véhicules candidats** — Livraison → Assistant d'achat
 * (`documentation/livraisons/chargement/plan-bibliotheque-d-achat.md`, lot B1).
 *
 * Les droits du simulateur (B-D6) : lire sous `delivery_rounds:read`, écrire
 * sous `delivery_rounds:write` — le verbe HTTP dit l'action, et il ne ment sur
 * aucune route ici. Archiver et réactiver sont des `POST` nommés. Il n'injecte
 * que les bus.
 */
@Controller("admin/delivery/library/vehicles")
@AdminSurface("delivery_rounds")
export class PurchaseVehicleCandidatesController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  /** `?archives=inclure` rend aussi les archivés. */
  @Get()
  @AgentRead("Les véhicules candidats à l'achat")
  list(
    @Query(new ZodQuery(purchaseLibraryListQuerySchema)) query: PurchaseLibraryListQuery,
  ): Promise<PurchaseVehicleCandidatesView> {
    return this.queries.execute<ListPurchaseVehicleCandidatesQuery, PurchaseVehicleCandidatesView>(
      new ListPurchaseVehicleCandidatesQuery(query.archives === "inclure"),
    );
  }

  @Post()
  @Idempotent(
    "par unicité : le nom d'un candidat de la bibliothèque est unique ; rejoué, la déclaration est refusée (409 PurchaseCandidateNameTakenError) avant toute écriture",
  )
  @HttpCode(HttpStatus.CREATED)
  async declare(
    @Body(new ZodBody(purchaseVehicleCandidatePayloadSchema))
    payload: PurchaseVehicleCandidatePayload,
    @StaffUserId() staffUserId: string,
  ): Promise<CreatedIdResponse> {
    const id = await this.commands.execute<DeclarePurchaseVehicleCandidateCommand, string>(
      new DeclarePurchaseVehicleCandidateCommand(payload, staffUserId),
    );
    return { id };
  }

  @Put(":id")
  @Idempotent("pose la fiche entière : rejouée, rien ne change et ni écriture ni fait ne partent")
  @HttpCode(HttpStatus.NO_CONTENT)
  async correct(
    @Param("id") id: string,
    @Body(new ZodBody(purchaseVehicleCandidatePayloadSchema))
    payload: PurchaseVehicleCandidatePayload,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<CorrectPurchaseVehicleCandidateCommand, void>(
      new CorrectPurchaseVehicleCandidateCommand(id, payload, staffUserId),
    );
  }

  @Post(":id/archive")
  @Idempotent(
    "transition : rejouée sur un candidat archivé, l'agrégat refuse (409 PurchaseCandidateAlreadyArchivedError) avant toute écriture",
  )
  @HttpCode(HttpStatus.NO_CONTENT)
  async archive(@Param("id") id: string, @StaffUserId() staffUserId: string): Promise<void> {
    await this.commands.execute<ArchivePurchaseVehicleCandidateCommand, void>(
      new ArchivePurchaseVehicleCandidateCommand(id, staffUserId),
    );
  }

  @Post(":id/reactivate")
  @Idempotent(
    "transition : rejouée sur un candidat en service, l'agrégat refuse (409 PurchaseCandidateNotArchivedError) avant toute écriture",
  )
  @HttpCode(HttpStatus.NO_CONTENT)
  async reactivate(@Param("id") id: string, @StaffUserId() staffUserId: string): Promise<void> {
    await this.commands.execute<ReactivatePurchaseVehicleCandidateCommand, void>(
      new ReactivatePurchaseVehicleCandidateCommand(id, staffUserId),
    );
  }

  /**
   * « Ajouter à la flotte » (B-D2) : le corps est la fiche COMPLÈTE du véhicule
   * réel. B-D6 : le droit du simulateur ET celui de la flotte.
   */
  @Post(":id/add-to-fleet")
  @RequireAlsoPermission("delivery_settings:write")
  @HttpCode(HttpStatus.CREATED)
  async addToFleet(
    @Param("id") id: string,
    @Body(new ZodBody(vehiclePayloadSchema)) payload: VehiclePayload,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<CreatedIdResponse> {
    const vehicleId = await this.commands.execute<
      AddPurchaseVehicleCandidateToFleetCommand,
      string
    >(new AddPurchaseVehicleCandidateToFleetCommand(id, payload, staffUserId, intentKey));
    return { id: vehicleId };
  }
}
