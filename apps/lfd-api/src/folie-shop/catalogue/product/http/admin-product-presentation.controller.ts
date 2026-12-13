import { Body, Controller, HttpCode, Param, Patch } from "@nestjs/common";
import { CommandBus } from "@nestjs/cqrs";

import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import { ZodBody } from "../../../../platform/shared/http/zod-body.pipe.js";
import { SetProductFitCommand } from "../garment/set-product-fit.js";
import { SetProductGarmentCommand } from "../garment/set-product-garment.js";
import { SetColourMediaCommand } from "../media/set-colour-media.js";
import { SetProductGalleryCommand } from "../media/set-product-gallery.js";
import {
  setProductFitSchema,
  setProductGarmentSchema,
  setProductImagesSchema,
  type SetProductFitBody,
  type SetProductGarmentBody,
  type SetProductImagesBody,
} from "./presentation-payloads.js";

/**
 * **Ce qu'un produit de la Folie Shop montre** : sa fiche textile, sa coupe,
 * sa galerie générale et la galerie de chaque couleur (`plan-catalogue.md`,
 * § 5.4, § 5.5, § 5.8). Chaque geste pose une valeur entière ; la lecture du
 * produit (`GET /folie-shop/admin/products/:id`) les rend, et les listes
 * fermées se lisent sur `GET /folie-shop/admin/garment-vocabulary`.
 */
@Controller("admin/products/:id")
@AdminSurface("folie_shop_catalogue")
export class AdminProductPresentationController {
  constructor(private readonly commands: CommandBus) {}

  @Patch("garment")
  @HttpCode(204)
  @Idempotent(
    "pose une valeur : rejouée, la même fiche textile ne s'écrit pas et ne journalise rien",
  )
  async setGarment(
    @Param("id") id: string,
    @Body(new ZodBody(setProductGarmentSchema)) body: SetProductGarmentBody,
  ): Promise<void> {
    await this.commands.execute<SetProductGarmentCommand, void>(
      new SetProductGarmentCommand(id, body.composition, body.careInstructions, body.traceability),
    );
  }

  @Patch("fit")
  @HttpCode(204)
  @Idempotent("pose une valeur : rejouées, la même coupe et le même mannequin ne s'écrivent pas")
  async setFit(
    @Param("id") id: string,
    @Body(new ZodBody(setProductFitSchema)) body: SetProductFitBody,
  ): Promise<void> {
    await this.commands.execute<SetProductFitCommand, void>(
      new SetProductFitCommand(id, body.fit, body.model),
    );
  }

  @Patch("gallery")
  @HttpCode(204)
  @Idempotent("pose une valeur : rejouée, la même galerie dans le même ordre ne s'écrit pas")
  async setGallery(
    @Param("id") id: string,
    @Body(new ZodBody(setProductImagesSchema)) body: SetProductImagesBody,
  ): Promise<void> {
    await this.commands.execute<SetProductGalleryCommand, void>(
      new SetProductGalleryCommand(id, body.images),
    );
  }

  @Patch("colours/:colourId/media")
  @HttpCode(204)
  @Idempotent(
    "pose une valeur : rejouée, la même galerie de la couleur dans le même ordre ne s'écrit pas",
  )
  async setColourMedia(
    @Param("id") id: string,
    @Param("colourId") colourId: string,
    @Body(new ZodBody(setProductImagesSchema)) body: SetProductImagesBody,
  ): Promise<void> {
    await this.commands.execute<SetColourMediaCommand, void>(
      new SetColourMediaCommand(id, colourId, body.images),
    );
  }
}
