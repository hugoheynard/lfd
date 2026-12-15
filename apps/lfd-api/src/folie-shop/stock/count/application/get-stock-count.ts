import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { StockCountNotFoundError } from "../domain/errors/count-errors.js";
import { StockCountReader } from "../domain/ports/stock-count.reader.js";
import { countView, type CountView } from "./count-view.js";

export class GetStockCountQuery {
  constructor(readonly countId: string) {}
}

/** Un inventaire : l'attendu, le compté, et ce qui retient sa fin. */
@QueryHandler(GetStockCountQuery)
export class GetStockCountHandler implements IQueryHandler<GetStockCountQuery, CountView> {
  constructor(private readonly counts: StockCountReader) {}

  async execute({ countId }: GetStockCountQuery): Promise<CountView> {
    const detail = await this.counts.one(countId);
    if (detail === null) {
      throw new StockCountNotFoundError(countId);
    }
    return countView(detail);
  }
}
