import {
  KitRecipe,
  type KitComponent,
  type KitRecipeDeclaration,
  type KitStanding,
} from "../kit-recipe.js";

/** Un coffret d'un mug et de deux t-shirts. */
export const BOX: readonly KitComponent[] = [
  { sku: "MUG", quantity: 1 },
  { sku: "TEE", quantity: 2 },
];

export const FREE: KitStanding = {
  known: new Set(["BOX", "MUG", "TEE"]),
  hasActiveRecipe: false,
  componentOf: [],
  kitsAmongComponents: [],
  holdings: [],
};

export const declared = (overrides: Partial<KitRecipeDeclaration> = {}): KitRecipe =>
  KitRecipe.declare({
    ...{ id: "r1", kitSku: "BOX", mode: "assembled", components: BOX },
    ...{ standing: FREE, at: new Date(0) },
    ...overrides,
  });
