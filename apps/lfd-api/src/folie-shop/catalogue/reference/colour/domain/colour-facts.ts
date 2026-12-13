import type { JournalFactType } from "@lfd/backoffice-contracts/journal-facts";

/**
 * Les faits de la couleur, sous le sujet `folie_shop_colour`. Des valeurs
 * écrites : elles gardent leur nom (`plan-catalogue.md`, § 6.1).
 */
export const COLOUR_FACTS = {
  declared: "folie_shop_colour.declared",
  renamed: "folie_shop_colour.renamed",
  hexChanged: "folie_shop_colour.hex_changed",
  archived: "folie_shop_colour.archived",
  restored: "folie_shop_colour.restored",
  deleted: "folie_shop_colour.deleted",
} as const satisfies Readonly<Record<string, JournalFactType>>;

export const COLOUR_SUBJECT = "folie_shop_colour";
