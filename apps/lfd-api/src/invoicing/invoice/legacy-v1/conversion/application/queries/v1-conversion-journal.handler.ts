import type { V1ConversionJournalPageView } from "@lfd/contracts";
import { QueryHandler, type IQueryHandler } from "@nestjs/cqrs";

import { V1ConversionJournalReader } from "../../domain/ports/v1-conversion-journal.reader.js";
import { V1ConversionJournalQuery } from "./v1-conversion-journal.query.js";

/** Le journal `invoice_body_conversion`, paginé : chaque pièce convertie et sa preuve. */
@QueryHandler(V1ConversionJournalQuery)
export class V1ConversionJournalHandler implements IQueryHandler<
  V1ConversionJournalQuery,
  V1ConversionJournalPageView
> {
  constructor(private readonly journal: V1ConversionJournalReader) {}

  async execute(query: V1ConversionJournalQuery): Promise<V1ConversionJournalPageView> {
    const { entries, total } = await this.journal.page(query.page, query.pageSize);
    return { entries, total, page: query.page, pageSize: query.pageSize };
  }
}
