import { searchBy } from "@lfd/contracts/text-search";
import { Injectable } from "@nestjs/common";

import { CatalogAdminReader } from "../../catalog/domain/ports/catalog-admin.reader.js";
import { CatalogReader } from "../../catalog/domain/ports/catalog.reader.js";
import type { BundleChoiceArticle } from "../domain/ports/bundle-choice-article.js";
import { BundleChoiceSearch } from "../domain/ports/bundle-choice.search.js";
import { catalogBundleArticles } from "./catalog-bundle-articles.js";

/**
 * La recherche de l'éditeur, par les ports du catalogue. Filtrée en mémoire :
 * le catalogue compte quelques centaines d'articles, et c'est un écran du
 * back-office.
 */
@Injectable()
export class CatalogBackedBundleChoiceSearch extends BundleChoiceSearch {
  constructor(
    private readonly admin: CatalogAdminReader,
    private readonly catalog: CatalogReader,
  ) {
    super();
  }

  async search(term: string, limit: number): Promise<readonly BundleChoiceArticle[]> {
    const articles = await catalogBundleArticles(this.admin, this.catalog);
    const admissible = articles.filter((article) => article.verdict === "admissible");
    return searchBy(admissible, term, (article) => [article.name, article.sku]).slice(0, limit);
  }
}
