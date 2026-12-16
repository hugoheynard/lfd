import type { KitRecipe } from "../entities/kit-recipe.js";

/** Le port d'**écriture** de la recette : son contenu ne s'écrit qu'une fois. */
export abstract class KitRecipeRepository {
  abstract load(id: string): Promise<KitRecipe | null>;

  /** @throws {KitAlreadyHasRecipeError} la base refuse une seconde recette en service pour ce kit. */
  abstract save(recipe: KitRecipe): Promise<void>;
}
