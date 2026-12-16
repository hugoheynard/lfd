import type { JournalFactType } from "@lfd/backoffice-contracts/journal-facts";

/** Les faits des kits (`plan-stock.md`, § 7.5, § 11) : des valeurs écrites, sans montant. */
export const KIT_FACTS = {
  recipeDeclared: "folie_shop_kit_recipe.declared",
  recipeArchived: "folie_shop_kit_recipe.archived",
  assembled: "folie_shop_stock.kit_assembled",
  disassembled: "folie_shop_stock.kit_disassembled",
} as const satisfies Readonly<Record<string, JournalFactType>>;

export const KIT_RECIPE_SUBJECT = "folie_shop_kit_recipe";
export const KIT_ORDER_SUBJECT = "folie_shop_kit_order";

/** La source des mouvements d'un assemblage au registre : une valeur écrite. */
export const KIT_ORDER_SOURCE_TYPE = "kit_order";
