import type { LocalizedText } from "../../../shared/domain/localized-text.js";
import type { ListedReferenceStatus } from "../../../shared/domain/reference-status.js";
import type { CategoryTemplateInput } from "../value-objects/category-template.js";

/** Une catégorie telle que l'écran d'administration la lit. */
export interface CategoryView {
  readonly id: string;
  readonly name: LocalizedText;
  readonly parentId: string | null;
  readonly slug: string;
  /** Les anciennes adresses, qui redirigent vers la courante. */
  readonly formerSlugs: readonly string[];
  readonly rank: number;
  readonly template: CategoryTemplateInput;
  readonly seo: {
    readonly title: LocalizedText | null;
    readonly description: LocalizedText | null;
  };
  readonly status: ListedReferenceStatus;
}

/** Un nœud de l'arbre : la catégorie et ses sous-catégories du même onglet, rangées. */
export interface CategoryNode extends CategoryView {
  readonly children: readonly CategoryNode[];
}

/**
 * Le port de **lecture** des catégories, distinct du dépôt (ISP). Les
 * catégories supprimées n'y paraissent pas.
 */
export abstract class CategoryReader {
  /** Les catégories d'un statut, à plat ; l'arbre se bâtit au-dessus. */
  abstract list(status: ListedReferenceStatus): Promise<readonly CategoryView[]>;

  /** Une catégorie non supprimée, ou `null`. */
  abstract one(id: string): Promise<CategoryView | null>;
}
