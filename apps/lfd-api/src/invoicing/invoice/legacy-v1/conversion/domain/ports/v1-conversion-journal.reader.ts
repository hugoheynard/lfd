import type { V1ConversionJournalEntryView } from "@lfd/contracts";

/** Une page du journal des conversions, et son total. */
export interface V1ConversionJournalPage {
  readonly entries: readonly V1ConversionJournalEntryView[];
  readonly total: number;
}

/** Port de LECTURE du journal `invoice_body_conversion`, le plus récent d'abord. */
export abstract class V1ConversionJournalReader {
  abstract page(page: number, pageSize: number): Promise<V1ConversionJournalPage>;
}
