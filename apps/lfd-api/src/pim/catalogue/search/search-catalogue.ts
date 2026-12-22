import { type IQueryHandler, QueryHandler } from "@nestjs/cqrs";
import type {
  CatalogueSearchCategory,
  CatalogueSearchProduct,
  CatalogueSearchView,
} from "@lfd/pim-contracts";

import { recordContent, PIM_CONTENT_KEYS } from "../../changes/application/pim-content-keys.js";
import { PimContents } from "../../changes/application/pim-contents.js";
import { AllCategoriesReader } from "../category/domain/ports/all-categories.reader.js";
import { AllProductsReader } from "../product/domain/ports/all-products.reader.js";

/** L'en-tête propose, il ne liste pas. */
const PRODUCTS_LIMIT = 5;
const CATEGORIES_LIMIT = 3;

/** Une proposition, et le texte plié où elle se cherche. */
interface Indexed<T> {
  readonly view: T;
  readonly text: string;
}

interface SearchIndex {
  readonly products: readonly Indexed<CatalogueSearchProduct>[];
  readonly categories: readonly Indexed<CatalogueSearchCategory>[];
}

/** Les fiches et les familles qui répondent à une saisie. */
export class SearchCatalogueQuery {
  constructor(readonly text: string) {}
}

/**
 * Cherche dans un index léger — noms et références — servi sous le numéro
 * `pim` : tant que le référentiel ne change pas, chercher ne relit aucune fiche.
 *
 * Une fiche se trouve aussi par ses déclinaisons. Une archivée reste trouvable :
 * on la cherche pour la restaurer. Une supprimée ne l'est pas.
 */
@QueryHandler(SearchCatalogueQuery)
export class SearchCatalogueHandler implements IQueryHandler<
  SearchCatalogueQuery,
  CatalogueSearchView
> {
  constructor(
    private readonly products: AllProductsReader,
    private readonly categories: AllCategoriesReader,
    private readonly contents: PimContents,
  ) {}

  async execute(query: SearchCatalogueQuery): Promise<CatalogueSearchView> {
    const index = await this.contents.contentOf(
      PIM_CONTENT_KEYS.searchIndex,
      () => this.fromBase(),
      recordContent<SearchIndex>("products", "categories"),
    );
    const words = folded(query.text).split(" ");
    return {
      products: matching(index.products, words, PRODUCTS_LIMIT),
      categories: matching(index.categories, words, CATEGORIES_LIMIT),
    };
  }

  private async fromBase(): Promise<SearchIndex> {
    const [products, categories] = await Promise.all([this.products.all(), this.categories.all()]);
    const categoryNames = new Map(categories.map(({ id, name }) => [id, name.fr]));
    return {
      products: products.flatMap((product) => {
        const { id, sku, name, categoryId, status, variants } = product.snapshot();
        if (status === "deleted") {
          return [];
        }
        const view = {
          id,
          name: name.fr,
          sku,
          status,
          categoryName: categoryNames.get(categoryId) ?? "",
        };
        const texts = [
          sku,
          ...Object.values(name),
          ...variants.flatMap((variant) => [variant.sku, ...Object.values(variant.name)]),
        ];
        return [{ view, text: folded(texts.join(" ")) }];
      }),
      categories: categories.map(({ id, name, isArchived }) => ({
        view: { id, name: name.fr, archived: isArchived },
        text: folded(Object.values(name).join(" ")),
      })),
    };
  }
}

/** Chaque mot se trouve ; ceux qui COMMENCENT par la saisie passent devant. */
function matching<T extends { readonly name: string }>(
  entries: readonly Indexed<T>[],
  words: readonly string[],
  limit: number,
): readonly T[] {
  const found = entries.filter(({ text }) => words.every((word) => text.includes(word)));
  const start = words.join(" ");
  const leads = ({ view }: Indexed<T>): boolean => folded(view.name).startsWith(start);
  return [...found.filter(leads), ...found.filter((entry) => !leads(entry))]
    .slice(0, limit)
    .map(({ view }) => view);
}

/** Sans casse, sans accent, un seul blanc entre deux mots. */
function folded(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/\s+/gu, " ")
    .trim();
}
