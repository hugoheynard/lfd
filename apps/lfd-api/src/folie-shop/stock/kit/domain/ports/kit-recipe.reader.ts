import type { KitMode, KitRecipeSnapshot, KitRecipeStatus } from "../entities/kit-recipe.js";

/** Ce qu'on cherche ; un critère absent ne filtre pas. */
export interface KitRecipeFilter {
  readonly status?: KitRecipeStatus | undefined;
  readonly mode?: KitMode | undefined;
  /** Les recettes de ces kits. */
  readonly kitSkus?: readonly string[] | undefined;
  /** Les recettes qui contiennent un de ces articles. */
  readonly componentSkus?: readonly string[] | undefined;
}

/** Le port de **lecture** des recettes. */
export abstract class KitRecipeReader {
  /** Par SKU du kit, la plus récente d'abord. */
  abstract list(filter: KitRecipeFilter): Promise<readonly KitRecipeSnapshot[]>;

  abstract one(id: string): Promise<KitRecipeSnapshot | null>;
}
