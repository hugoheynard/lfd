import { z } from "zod";

/** La recherche du référentiel depuis l'en-tête du back-office. */

const CATALOGUE_SEARCH_MIN_LENGTH = 2;
const CATALOGUE_SEARCH_MAX_LENGTH = 100;

/** Un nom, dans n'importe quelle langue, ou une référence. */
export const catalogueSearchQuerySchema = z.strictObject({
  q: z
    .string()
    .trim()
    .min(CATALOGUE_SEARCH_MIN_LENGTH, "au moins 2 caractères")
    .max(CATALOGUE_SEARCH_MAX_LENGTH, "100 caractères au plus"),
});
export type CatalogueSearchQuery = z.infer<typeof catalogueSearchQuerySchema>;

export interface CatalogueSearchProduct {
  readonly id: string;
  readonly name: string;
  readonly sku: string;
  readonly categoryName: string;
  readonly status: "draft" | "published" | "archived";
}

export interface CatalogueSearchCategory {
  readonly id: string;
  readonly name: string;
  readonly archived: boolean;
}

export interface CatalogueSearchView {
  readonly products: readonly CatalogueSearchProduct[];
  readonly categories: readonly CatalogueSearchCategory[];
}
