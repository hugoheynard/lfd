import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { SellingSourcesReader, type ShopSource } from "../domain/ports/selling-sources.reader.js";

export class ListWebSourcesQuery {}

/** Les boutiques en service et ce que chacune ouvre à la vente en ligne, fermées comprises. */
@QueryHandler(ListWebSourcesQuery)
export class ListWebSourcesHandler implements IQueryHandler<
  ListWebSourcesQuery,
  readonly ShopSource[]
> {
  constructor(private readonly sources: SellingSourcesReader) {}

  execute(): Promise<readonly ShopSource[]> {
    return this.sources.shops();
  }
}
