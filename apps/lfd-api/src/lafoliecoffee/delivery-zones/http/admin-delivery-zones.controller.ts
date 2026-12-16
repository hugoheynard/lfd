import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import {
  type AdminDeliveryZoneView,
  type CreatedDeliveryZoneResponse,
  type DeliveryZonePayload,
  deliveryZonePayloadSchema,
  type UncoveredPostalCodeView,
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
} from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { ZodBody } from "../../../platform/shared/http/zod-body.pipe.js";
import { CreateDeliveryZoneCommand } from "../application/create-delivery-zone.command.js";
import { ListAdminDeliveryZonesQuery } from "../application/list-admin-delivery-zones.query.js";
import { ListUncoveredPostalCodesQuery } from "../application/list-uncovered-postal-codes.query.js";
import { RemoveDeliveryZoneCommand } from "../application/remove-delivery-zone.command.js";
import { UpdateDeliveryZoneCommand } from "../application/update-delivery-zone.command.js";
import { Idempotent } from "../../../platform/shared/http/idempotent.decorator.js";
import { IntentKey } from "../../../platform/shared/http/intent-key.decorator.js";
import { StaffUserId } from "../../../platform/auth/staff.decorator.js";
import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";

/**
 * Gestion **staff** des zones de livraison (Exploitation › Livraison › Zones
 * de livraison). Surface staff murée par `@AdminSurface` : identité vérifiée,
 * puis périmètre — `delivery_fee` depuis le 2026-10-10, sortie de
 * `b2b_settings` : une zone, c'est un frais.
 */
@Controller("admin/delivery-zones")
@AdminSurface("delivery_fee")
export class AdminDeliveryZonesController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  /**
   * Les zones avec leurs remplacements par audience (0b) — ce que la route
   * publique `GET /delivery-zones` ne sert pas.
   */
  @Get()
  @AgentRead("Les zones de livraison, leurs codes postaux et leurs frais")
  list(): Promise<readonly AdminDeliveryZoneView[]> {
    return this.queries.execute<ListAdminDeliveryZonesQuery, readonly AdminDeliveryZoneView[]>(
      new ListAdminDeliveryZonesQuery(),
    );
  }

  /**
   * Les codes postaux d'adresses de livraison qu'aucune zone ne couvre : ces
   * comptes ne peuvent pas être livrés. Lu par l'écran des zones pour proposer
   * d'ajouter un tarif.
   */
  @Get("uncovered-postal-codes")
  @AgentRead("Les codes postaux de clients qu'aucune zone de livraison ne couvre")
  uncoveredPostalCodes(): Promise<readonly UncoveredPostalCodeView[]> {
    return this.queries.execute<ListUncoveredPostalCodesQuery, readonly UncoveredPostalCodeView[]>(
      new ListUncoveredPostalCodesQuery(),
    );
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(
    @Body(new ZodBody(deliveryZonePayloadSchema)) payload: DeliveryZonePayload,
    @StaffUserId() staffUserId: string,
    @IntentKey() intentKey: string,
  ): Promise<CreatedDeliveryZoneResponse> {
    const id = await this.commands.execute<CreateDeliveryZoneCommand, string>(
      new CreateDeliveryZoneCommand(payload, staffUserId, intentKey),
    );
    return { id };
  }

  @Patch(":id")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "remplace une zone : rejouée, la même requête trouve la zone identique (le dépôt rend false) et rien n'est écrit, journalisé ni purgé",
  )
  async update(
    @Param("id") id: string,
    @Body(new ZodBody(deliveryZonePayloadSchema)) payload: DeliveryZonePayload,
  ): Promise<void> {
    await this.commands.execute<UpdateDeliveryZoneCommand, void>(
      new UpdateDeliveryZoneCommand(id, payload),
    );
  }

  @Delete(":id")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "retire une zone : rejouée, elle n'existe plus et la requête est refusée (404 DeliveryZoneNotFoundError) sous le verrou de la zone, avant toute écriture, tout fait ni toute purge du cache",
  )
  async remove(@Param("id") id: string): Promise<void> {
    await this.commands.execute<RemoveDeliveryZoneCommand, void>(new RemoveDeliveryZoneCommand(id));
  }
}
