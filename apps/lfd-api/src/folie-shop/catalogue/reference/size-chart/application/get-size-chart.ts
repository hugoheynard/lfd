import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { SizeChartNotFoundError } from "../domain/errors/size-chart-errors.js";
import { SizeChartReader, type SizeChartView } from "../domain/ports/size-chart.reader.js";

export class GetSizeChartQuery {
  constructor(readonly id: string) {}
}

/** Une grille, ou 404 si elle n'existe pas ou a été supprimée. */
@QueryHandler(GetSizeChartQuery)
export class GetSizeChartHandler implements IQueryHandler<GetSizeChartQuery, SizeChartView> {
  constructor(private readonly reader: SizeChartReader) {}

  async execute(query: GetSizeChartQuery): Promise<SizeChartView> {
    const chart = await this.reader.one(query.id);
    if (chart === null) {
      throw new SizeChartNotFoundError(query.id);
    }
    return chart;
  }
}
