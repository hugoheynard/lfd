import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import {
  type CreatedPickupResponse,
  type PickupAddressPayload,
  pickupAddressPayloadSchema,
  type PickupAddressUpdatePayload,
  pickupAddressUpdatePayloadSchema,
  type PublicPickupSchedulePayload,
  publicPickupSchedulePayloadSchema,
  type PublicPickupScheduleView,
} from "@lfd/contracts";
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
} from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { ZodBody } from "../../../platform/shared/http/zod-body.pipe.js";
import { GetPublicPickupScheduleQuery } from "../application/get-public-pickup-schedule.query.js";
import { SavePublicPickupScheduleCommand } from "../application/save-public-pickup-schedule.command.js";
import { CreatePickupAddressCommand } from "../application/create-pickup-address.command.js";
import { RemovePickupAddressCommand } from "../application/remove-pickup-address.command.js";
import { UpdatePickupAddressCommand } from "../application/update-pickup-address.command.js";
import { Idempotent } from "../../../platform/shared/http/idempotent.decorator.js";
import { IntentKey } from "../../../platform/shared/http/intent-key.decorator.js";
import { StaffUserId } from "../../../platform/auth/staff.decorator.js";
import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";

/**
 * Gestion **staff** des points de retrait (page Réglages). Ajouter / éditer /
 * Surface staff murée par `@AdminSurface` : identité vérifiée, puis périmètre.
 */
@Controller("admin/pickup-addresses")
@AdminSurface("b2b_settings")
export class AdminPickupAddressesController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(
    @Body(new ZodBody(pickupAddressPayloadSchema)) payload: PickupAddressPayload,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<CreatedPickupResponse> {
    const id = await this.commands.execute<CreatePickupAddressCommand, string>(
      new CreatePickupAddressCommand(payload, staffUserId, intentKey),
    );
    return { id };
  }

  /**
   * Schéma de MODIFICATION, sans défaut sur les clientèles : absentes, elles
   * restent telles quelles (plan, D2 — vitruve S2).
   */
  @Patch(":id")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "pose le lieu : rejouée, la même requête trouve le lieu identique (Site.revise rend false) et rien n'est écrit, journalisé ni purgé",
  )
  async update(
    @Param("id") id: string,
    @Body(new ZodBody(pickupAddressUpdatePayloadSchema)) payload: PickupAddressUpdatePayload,
  ): Promise<void> {
    await this.commands.execute<UpdatePickupAddressCommand, void>(
      new UpdatePickupAddressCommand(id, payload),
    );
  }

  @Delete(":id")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "archive un point de retrait : rejoué sur un site archivé, l'agrégat refuse (409 ArchivedSiteError) avant toute écriture, tout fait ni toute purge du cache",
  )
  async remove(@Param("id") id: string): Promise<void> {
    await this.commands.execute<RemovePickupAddressCommand, void>(
      new RemovePickupAddressCommand(id),
    );
  }

  /**
   * L'horaire **public** du point — ses plages de créneaux et ses fermetures.
   *
   * 🔴 Une surface à part, et non un champ de plus sur le point : les heures
   * PRO (`opening`) ne sont ni lues ni écrites ici, et ce plan n'y touche pas
   * (`documentation/commandes/passation/les-creneaux-de-retrait-public.md`). Un point dont cette
   * route rend deux listes vides se comporte exactement comme avant (D6).
   */
  @Get(":id/creneaux-publics")
  @AgentRead(
    "L'horaire de retrait des particuliers d'un point, vu de la page des points de retrait",
  )
  publicSchedule(@Param("id") id: string): Promise<PublicPickupScheduleView> {
    return this.queries.execute<GetPublicPickupScheduleQuery, PublicPickupScheduleView>(
      new GetPublicPickupScheduleQuery(id),
    );
  }

  /**
   * Enregistre l'horaire public **en bloc**. `PUT` idempotent plutôt qu'un CRUD
   * à trois verbes : le chevauchement se juge sur l'ensemble, et l'écran édite
   * une grille entière.
   */
  @Put(":id/creneaux-publics")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "remplace la grille en bloc : rejouée, la même requête trouve la grille identique (PickupSchedule.replace rend false) et rien n'est écrit ni journalisé",
  )
  async savePublicSchedule(
    @Param("id") id: string,
    @Body(new ZodBody(publicPickupSchedulePayloadSchema)) payload: PublicPickupSchedulePayload,
  ): Promise<void> {
    await this.commands.execute<SavePublicPickupScheduleCommand, void>(
      new SavePublicPickupScheduleCommand(id, payload),
    );
  }
}
