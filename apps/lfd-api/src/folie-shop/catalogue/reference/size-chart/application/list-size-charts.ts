import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import type { ListedReferenceStatus } from "../../../shared/domain/reference-status.js";
import { SizeChartReader, type SizeChartView } from "../domain/ports/size-chart.reader.js";

/** Les grilles en service, ou celles de l'onglet « Archivées ». Jamais les supprimées. */
export class ListSizeChartsQuery {
  constructor(readonly status: ListedReferenceStatus) {}
}

@QueryHandler(ListSizeChartsQuery)
export class ListSizeChartsHandler implements IQueryHandler<
  ListSizeChartsQuery,
  readonly SizeChartView[]
> {
  constructor(private readonly reader: SizeChartReader) {}

  execute(query: ListSizeChartsQuery): Promise<readonly SizeChartView[]> {
    return this.reader.list(query.status);
  }
}
