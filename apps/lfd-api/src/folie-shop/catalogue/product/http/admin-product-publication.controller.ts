import type { FolieShopPublicationGapsView } from "@lfd/backoffice-contracts";
import { Body, Controller, Get, HttpCode, Param, Patch, Post } from "@nestjs/common";
import { CommandBus, QueryBus } from "@nestjs/cqrs";

import { AdminSurface } from "../../../../platform/auth/admin-surface.decorator.js";
import { Idempotent } from "../../../../platform/shared/http/idempotent.decorator.js";
import { ZodBody } from "../../../../platform/shared/http/zod-body.pipe.js";
import {
  GetPublicationGapsQuery,
  type PublicationGapsView,
} from "../publication/get-publication-gaps.js";
import { PublishProductCommand } from "../publication/publish-product.js";
import { UnpublishProductCommand } from "../publication/unpublish-product.js";
import { ChangeProductSlugCommand } from "../seo/change-product-slug.js";
import { SetProductSeoCommand } from "../seo/set-product-seo.js";
import {
  changeProductSlugSchema,
  setProductSeoSchema,
  type ChangeProductSlugBody,
  type SetProductSeoBody,
} from "./publication-payloads.js";
import { AgentRead } from "../../../../platform/agent-reads/agent-read.decorator.js";

/**
 * **L'adresse et la mise en ligne d'un produit de la Folie Shop**
 * (`plan-catalogue.md`, § 5.6, § 5.7, § 5.9) : l'adresse de sa page, ses
 * textes pour les moteurs de recherche, publier, dépublier, et la liste de
 * ce qui manque pour publier.
 */
@Controller("admin/products/:id")
@AdminSurface("folie_shop_catalogue")
export class AdminProductPublicationController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
  ) {}

  /** Les manques, chacun nommé avec ses SKU ou ses couleurs : vide, le produit est publiable. */
  @Get("publication-gaps")
  @AgentRead("Ce qui manque à un produit de la Folie Shop pour être publié")
  gaps(@Param("id") id: string): Promise<FolieShopPublicationGapsView> {
    return this.queries.execute<GetPublicationGapsQuery, PublicationGapsView>(
      new GetPublicationGapsQuery(id),
    );
  }

  @Patch("slug")
  @HttpCode(204)
  @Idempotent(
    "pose une valeur : rejouée, la même adresse est déjà la courante et ne s'écrit pas ; l'ancienne reste dans l'historique",
  )
  async changeSlug(
    @Param("id") id: string,
    @Body(new ZodBody(changeProductSlugSchema)) body: ChangeProductSlugBody,
  ): Promise<void> {
    await this.commands.execute<ChangeProductSlugCommand, void>(
      new ChangeProductSlugCommand(id, body.slug),
    );
  }

  @Patch("seo")
  @HttpCode(204)
  @Idempotent("pose une valeur : rejoués, les mêmes textes ne s'écrivent pas")
  async setSeo(
    @Param("id") id: string,
    @Body(new ZodBody(setProductSeoSchema)) body: SetProductSeoBody,
  ): Promise<void> {
    await this.commands.execute<SetProductSeoCommand, void>(
      new SetProductSeoCommand(id, body.title, body.description),
    );
  }

  /** 409 avec chaque manque nommé ; la liste en données se relit sur `publication-gaps`. */
  @Post("publish")
  @HttpCode(204)
  @Idempotent("pose un état : publier un produit en ligne ne fait rien")
  async publish(@Param("id") id: string): Promise<void> {
    await this.commands.execute<PublishProductCommand, void>(new PublishProductCommand(id));
  }

  @Post("unpublish")
  @HttpCode(204)
  @Idempotent(
    "par état : rejouée, le produit n'est plus en ligne et le geste est refusé (409), rien ne s'écrit",
  )
  async unpublish(@Param("id") id: string): Promise<void> {
    await this.commands.execute<UnpublishProductCommand, void>(new UnpublishProductCommand(id));
  }
}
