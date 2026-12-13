import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { CategoryNotFoundError } from "../domain/errors/category-errors.js";
import { CategoryReader, type CategoryView } from "../domain/ports/category.reader.js";

export class GetCategoryQuery {
  constructor(readonly id: string) {}
}

/** Une catégorie, ou 404 si elle n'existe pas ou a été supprimée. */
@QueryHandler(GetCategoryQuery)
export class GetCategoryHandler implements IQueryHandler<GetCategoryQuery, CategoryView> {
  constructor(private readonly reader: CategoryReader) {}

  async execute(query: GetCategoryQuery): Promise<CategoryView> {
    const category = await this.reader.one(query.id);
    if (category === null) {
      throw new CategoryNotFoundError(query.id);
    }
    return category;
  }
}
