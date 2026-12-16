import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import {
  CategoryDirectoryReader,
  type DirectoryCategory,
  type DirectoryPage,
  type DirectorySearch,
} from "../../../catalogue/channels/index.js";

export class SearchCategoriesQuery {
  constructor(readonly search: DirectorySearch) {}
}

/** Les catégories où un budget, une courbe ou une couverture se pose, sous le droit des achats. */
@QueryHandler(SearchCategoriesQuery)
export class SearchCategoriesHandler implements IQueryHandler<
  SearchCategoriesQuery,
  DirectoryPage<DirectoryCategory>
> {
  constructor(private readonly categories: CategoryDirectoryReader) {}

  execute({ search }: SearchCategoriesQuery): Promise<DirectoryPage<DirectoryCategory>> {
    return this.categories.find(search);
  }
}
