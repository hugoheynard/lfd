import {
  articleLabeller,
  type Labelled,
  type VariantClassificationReader,
} from "../../../catalogue/channels/index.js";
import type { KitComponent, KitRecipeSnapshot } from "../domain/entities/kit-recipe.js";

/** Une recette, le kit et ses composants nommés. */
export interface KitRecipeView extends Omit<KitRecipeSnapshot, "components"> {
  /** `null` : le catalogue ne connaît pas ce SKU. */
  readonly article: Labelled<KitComponent>["article"];
  readonly components: readonly Labelled<KitComponent>[];
}

/** Nomme des recettes en une lecture du catalogue. */
export async function kitRecipeViews(
  catalogue: VariantClassificationReader,
  recipes: readonly KitRecipeSnapshot[],
): Promise<readonly KitRecipeView[]> {
  const label = await articleLabeller(
    catalogue,
    recipes.flatMap(({ kitSku, components }) => [{ sku: kitSku }, ...components]),
  );
  return recipes.map((recipe) => ({
    ...recipe,
    article: label({ sku: recipe.kitSku }).article,
    components: recipe.components.map(label),
  }));
}
