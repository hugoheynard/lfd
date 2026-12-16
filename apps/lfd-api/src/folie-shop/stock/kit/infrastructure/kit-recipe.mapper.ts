import type {
  FolieShopStockKitRecipe as RecipeRow,
  FolieShopStockKitRecipeComponent as ComponentRow,
  Prisma,
} from "../../../../platform/database/client/client.js";
import { compareCodes } from "../../ledger/domain/services/stock-posting.js";
import type { KitRecipeSnapshot } from "../domain/entities/kit-recipe.js";

export const KIT_RECIPE_PARTS = {
  components: true,
} satisfies Prisma.FolieShopStockKitRecipeInclude;

/** Ligne → instantané, composants par SKU : l'ordre des verrous du stock. */
export function toSnapshot({
  kitRef,
  components,
  ...row
}: RecipeRow & { readonly components: readonly ComponentRow[] }): KitRecipeSnapshot {
  return {
    ...row,
    kitSku: kitRef,
    components: components
      .map(({ itemRef, quantity }) => ({ sku: itemRef, quantity }))
      .sort((a, b) => compareCodes(a.sku, b.sku)),
  };
}
