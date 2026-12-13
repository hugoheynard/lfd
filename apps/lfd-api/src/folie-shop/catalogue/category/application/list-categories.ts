import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import type { ListedReferenceStatus } from "../../shared/domain/reference-status.js";
import { CategoryReader, type CategoryNode } from "../domain/ports/category.reader.js";
import { buildCategoryTree } from "../domain/services/category-tree.js";

/** L'arbre des catégories en service, ou celui de l'onglet « Archivées ». Jamais les supprimées. */
export class ListCategoriesQuery {
  constructor(readonly status: ListedReferenceStatus) {}
}

@QueryHandler(ListCategoriesQuery)
export class ListCategoriesHandler implements IQueryHandler<
  ListCategoriesQuery,
  readonly CategoryNode[]
> {
  constructor(private readonly reader: CategoryReader) {}

  async execute(query: ListCategoriesQuery): Promise<readonly CategoryNode[]> {
    return buildCategoryTree(await this.reader.list(query.status));
  }
}
