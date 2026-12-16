import { z } from "zod";

import { KIT_MODES, KIT_RECIPE_STATUSES } from "../domain/entities/kit-recipe.js";

/** Forme des corps des kits ; le contenu et les quantités se jugent dans les agrégats. */

const COMPONENTS_MAX = 200;

export const declareKitRecipeSchema = z.strictObject({
  kitSku: z.string(),
  mode: z.enum(KIT_MODES),
  components: z
    .array(z.strictObject({ sku: z.string(), quantity: z.number() }))
    .max(COMPONENTS_MAX),
});
export type DeclareKitRecipeBody = z.infer<typeof declareKitRecipeSchema>;

export const kitRecipesQuerySchema = z.strictObject({
  status: z.enum(KIT_RECIPE_STATUSES).default("active"),
});
export type KitRecipesQuery = z.infer<typeof kitRecipesQuerySchema>;

export const kitOrderSchema = z.strictObject({
  recipeId: z.string().min(1),
  locationId: z.string().min(1),
  binId: z.string().min(1),
  quantity: z.number(),
});
export type KitOrderBody = z.infer<typeof kitOrderSchema>;
