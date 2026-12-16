import {
  type StorefrontCatalogView,
  type StorefrontPayload,
  storefrontPayloadSchema,
  type StorefrontSettingsPayload,
  storefrontSettingsPayloadSchema,
  type StorefrontSettingsView,
  type StorefrontView,
} from "@lfd/contracts";
import { Body, Controller, Get, HttpCode, HttpStatus, Put } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AdminSurface } from "../../../platform/auth/admin-surface.decorator.js";
import { StaffUserId } from "../../../platform/auth/staff.decorator.js";
import { ZodBody } from "../../../platform/shared/http/zod-body.pipe.js";
import { GetStorefrontCatalogQuery } from "../application/get-storefront-catalog.query.js";
import { GetStorefrontQuery } from "../application/get-storefront.query.js";
import { SaveStorefrontCommand } from "../application/save-storefront.command.js";
import { GetStorefrontSettingsQuery } from "../application/get-storefront-settings.query.js";
import { SetStorefrontAllergenDisplayCommand } from "../application/set-storefront-allergen-display.command.js";
import { Idempotent } from "../../../platform/shared/http/idempotent.decorator.js";
import { AgentRead } from "../../../platform/agent-reads/agent-read.decorator.js";

/**
 * **L'éditeur de la vitrine** — charger, enregistrer (plan
 * `documentation/commandes/boutique/boutique-rayon-layout.md`, D6 et D7).
 *
 * Murée par sa propre ressource, `b2b_storefront` : `GET` demande
 * `b2b_storefront:read`, `PUT` `b2b_storefront:write`. Accordée à `admin` et
 * `communication` — pas à `b2b_settings`, qui ouvrirait la communication aux
 * points de retrait et aux heures limites.
 */
@Controller("admin/storefront")
@AdminSurface("b2b_storefront")
export class AdminStorefrontController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  @Get()
  @AgentRead("La composition de la vitrine de la boutique : rayons, cases et visuels")
  read(): Promise<StorefrontView> {
    return this.queries.execute<GetStorefrontQuery, StorefrontView>(new GetStorefrontQuery());
  }

  /**
   * Les rayons et les articles que l'éditeur désigne — sans prix ni réglages.
   * Sous `b2b_storefront:read`, et non `lfc_catalog` : la communication
   * compose la vitrine sans avoir à voir le paramétrage du catalogue.
   */
  @Get("catalog")
  @AgentRead("Les rayons et articles qu'on peut placer dans la vitrine, sans prix")
  catalog(): Promise<StorefrontCatalogView> {
    return this.queries.execute<GetStorefrontCatalogQuery, StorefrontCatalogView>(
      new GetStorefrontCatalogQuery(),
    );
  }

  /**
   * Enregistre la vitrine ENTIÈRE, et la publie. `PUT` : l'éditeur renvoie tout
   * ce qu'il a chargé, et la révision qui va avec. 409 si quelqu'un a
   * enregistré entre-temps ; l'éditeur relit ensuite (`GET`).
   */
  @Put()
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "porte la révision chargée : rejouée après le premier succès, la vitrine a changé de révision et l'agrégat refuse (409 StorefrontChangedError) avant toute écriture",
  )
  async save(
    @Body(new ZodBody(storefrontPayloadSchema)) payload: StorefrontPayload,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<SaveStorefrontCommand, void>(
      new SaveStorefrontCommand(payload, staffUserId),
    );
  }

  /** Les réglages globaux de la vitrine — la place des allergènes (2026-10-27). */
  @Get("settings")
  @AgentRead("Les réglages généraux de la vitrine, dont la place des allergènes")
  settings(): Promise<StorefrontSettingsView> {
    return this.queries.execute<GetStorefrontSettingsQuery, StorefrontSettingsView>(
      new GetStorefrontSettingsQuery(),
    );
  }

  /**
   * Règle la place des allergènes en boutique, tout de suite — à part de la
   * révision de la vitrine : régler ne refuse pas un éditeur ouvert.
   */
  @Put("settings")
  @HttpCode(HttpStatus.NO_CONTENT)
  @Idempotent(
    "pose l'affichage des allergènes : rejoué, la valeur ne change pas et le fait n'est journalisé que sur un changement",
  )
  async saveSettings(
    @Body(new ZodBody(storefrontSettingsPayloadSchema)) payload: StorefrontSettingsPayload,
    @StaffUserId() staffUserId: string,
  ): Promise<void> {
    await this.commands.execute<SetStorefrontAllergenDisplayCommand, void>(
      new SetStorefrontAllergenDisplayCommand(payload.allergenDisplay, staffUserId),
    );
  }
}
