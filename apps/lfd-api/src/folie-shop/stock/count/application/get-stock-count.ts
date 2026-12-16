import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import {
  articleLabeller,
  VariantClassificationReader,
  type WithLabelled,
} from "../../../catalogue/channels/index.js";
import { StockCountNotFoundError } from "../domain/errors/count-errors.js";
import { StockCountReader } from "../domain/ports/stock-count.reader.js";
import { countView, type CountView } from "./count-view.js";

export class GetStockCountQuery {
  constructor(readonly countId: string) {}
}

/** CountView, chaque article nommé. */
export type NamedCountView = WithLabelled<CountView, "lines">;

/** Un inventaire : l'attendu, le compté, et ce qui retient sa fin. */
@QueryHandler(GetStockCountQuery)
export class GetStockCountHandler implements IQueryHandler<GetStockCountQuery, NamedCountView> {
  constructor(
    private readonly counts: StockCountReader,
    private readonly catalogue: VariantClassificationReader,
  ) {}

  async execute({ countId }: GetStockCountQuery): Promise<NamedCountView> {
    const detail = await this.counts.one(countId);
    if (detail === null) {
      throw new StockCountNotFoundError(countId);
    }
    const view = countView(detail);
    const label = await articleLabeller(this.catalogue, view.lines);
    return { ...view, lines: view.lines.map(label) };
  }
}
