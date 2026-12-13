import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { ProductNotFoundError } from "../domain/errors/product-errors.js";
import { ProductReader, type ProductView } from "../domain/ports/product.reader.js";

export class GetProductQuery {
  constructor(readonly id: string) {}
}

/** Un produit, ses axes et ses déclinaisons ; 404 s'il n'existe pas ou a été supprimé. */
@QueryHandler(GetProductQuery)
export class GetProductHandler implements IQueryHandler<GetProductQuery, ProductView> {
  constructor(private readonly reader: ProductReader) {}

  async execute(query: GetProductQuery): Promise<ProductView> {
    const product = await this.reader.one(query.id);
    if (product === null) {
      throw new ProductNotFoundError(query.id);
    }
    return product;
  }
}
