import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { SourceMovementsReader } from "../../ledger/domain/ports/source-movements.reader.js";
import { StockValueReader } from "../../ledger/domain/ports/stock-value.reader.js";
import { StockCountNotFoundError } from "../domain/errors/count-errors.js";
import { StockCountReader } from "../domain/ports/stock-count.reader.js";
import { COUNT_SOURCE_TYPE } from "../domain/services/count-posting.js";
import { countValueView, type CountValueView } from "./count-view.js";

export class GetStockCountValueQuery {
  constructor(readonly countId: string) {}
}

/** Ce que valent les écarts d'un inventaire, pour qui l'approuve. */
@QueryHandler(GetStockCountValueQuery)
export class GetStockCountValueHandler implements IQueryHandler<
  GetStockCountValueQuery,
  CountValueView
> {
  constructor(
    private readonly counts: StockCountReader,
    private readonly values: StockValueReader,
    private readonly movements: SourceMovementsReader,
  ) {}

  async execute({ countId }: GetStockCountValueQuery): Promise<CountValueView> {
    const detail = await this.counts.one(countId);
    if (detail === null) {
      throw new StockCountNotFoundError(countId);
    }
    const skus = [...new Set(detail.state.lines.map((line) => line.sku))];
    const [values, posted] = await Promise.all([
      this.values.valuesOf(skus),
      this.movements.of({ type: COUNT_SOURCE_TYPE, id: countId }),
    ]);
    return countValueView(detail, values, posted);
  }
}
