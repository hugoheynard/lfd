import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { VariantClassificationReader } from "../../../catalogue/channels/index.js";
import type { KitRecipeStatus } from "../domain/entities/kit-recipe.js";
import { KitRecipeReader } from "../domain/ports/kit-recipe.reader.js";
import { kitRecipeViews, type KitRecipeView } from "./kit-recipe-view.js";

export class ListKitRecipesQuery {
  constructor(readonly status: KitRecipeStatus) {}
}

/** Les recettes, en service ou archivées, par SKU du kit. */
@QueryHandler(ListKitRecipesQuery)
export class ListKitRecipesHandler implements IQueryHandler<
  ListKitRecipesQuery,
  readonly KitRecipeView[]
> {
  constructor(
    private readonly recipes: KitRecipeReader,
    private readonly catalogue: VariantClassificationReader,
  ) {}

  async execute({ status }: ListKitRecipesQuery): Promise<readonly KitRecipeView[]> {
    return kitRecipeViews(this.catalogue, await this.recipes.list({ status }));
  }
}
