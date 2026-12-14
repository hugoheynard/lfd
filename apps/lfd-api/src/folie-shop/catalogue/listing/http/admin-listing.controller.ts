import { Controller, HttpCode, Post } from "@nestjs/common";
import { CommandBus } from "@nestjs/cqrs";

import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import { RebuildListingCommand } from "../application/rebuild-listing.js";

/**
 * **L'entretien de la vitrine filtrée** de la Folie Shop
 * (`plan-catalogue.md`, § 6.3) : la reconstruire depuis les produits. À
 * lancer une fois après le déploiement qui crée la projection, puis chaque
 * fois qu'on doute d'elle.
 *
 * Monté sous `/folie-shop` : l'adresse est `/folie-shop/admin/listing/rebuild`.
 */
@Controller("admin/listing")
@AdminSurface("folie_shop_catalogue")
export class AdminListingController {
  constructor(private readonly commands: CommandBus) {}

  @Post("rebuild")
  @HttpCode(204)
  @Idempotent(
    "récrit ce qui se dérive des produits : rejouée, la reconstruction écrit les mêmes lignes",
  )
  async rebuild(): Promise<void> {
    await this.commands.execute<RebuildListingCommand, void>(new RebuildListingCommand());
  }
}
