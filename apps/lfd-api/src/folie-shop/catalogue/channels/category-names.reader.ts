import type { LocalizedText } from "../shared/domain/localized-text.js";

/**
 * **Le nom de ces catégories** (`plan-stock.md`, § 10.3 bis) : les achats
 * tiennent un budget, une courbe de tailles et une couverture par catégorie,
 * et n'en gardent que l'identifiant.
 */
export abstract class CategoryNamesReader {
  /** Une catégorie inconnue ou supprimée n'a pas d'entrée ; une archivée en a une. */
  abstract namesOf(categoryIds: readonly string[]): Promise<ReadonlyMap<string, LocalizedText>>;
}
