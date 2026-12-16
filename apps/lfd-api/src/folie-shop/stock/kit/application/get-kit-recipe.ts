import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { VariantClassificationReader } from "../../../catalogue/channels/index.js";
import { KitRecipeNotFoundError } from "../domain/errors/kit-errors.js";
import { KitRecipeReader } from "../domain/ports/kit-recipe.reader.js";
import { kitRecipeViews, type KitRecipeView } from "./kit-recipe-view.js";

export class GetKitRecipeQuery {
  constructor(readonly recipeId: string) {}
}

/** Une recette ; 404 si elle n'existe pas. */
@QueryHandler(GetKitRecipeQuery)
export class GetKitRecipeHandler implements IQueryHandler<GetKitRecipeQuery, KitRecipeView> {
  constructor(
    private readonly recipes: KitRecipeReader,
    private readonly catalogue: VariantClassificationReader,
  ) {}

  async execute({ recipeId }: GetKitRecipeQuery): Promise<KitRecipeView> {
    const recipe = await this.recipes.one(recipeId);
    const [view] = recipe === null ? [] : await kitRecipeViews(this.catalogue, [recipe]);
    if (view === undefined) {
      throw new KitRecipeNotFoundError(recipeId);
    }
    return view;
  }
}
