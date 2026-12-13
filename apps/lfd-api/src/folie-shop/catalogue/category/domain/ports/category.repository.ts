import type { Category } from "../entities/category.js";

/** Le port d'**écriture** de la catégorie : il rend l'agrégat et le reprend en entier. */
export abstract class CategoryRepository {
  /** La catégorie, supprimées comprises (c'est l'agrégat qui les refuse), ou `null`. */
  abstract load(id: string): Promise<Category | null>;

  /**
   * Écrit la catégorie et chacune de ses adresses, courante et anciennes.
   *
   * @throws {CategorySlugTakenError} la base refuse une adresse : une autre
   *         saisie l'a prise entre la vérification du geste et l'écriture.
   */
  abstract save(category: Category): Promise<void>;
}
