/** Une page du journal des conversions, la plus récente d'abord. */
export class V1ConversionJournalQuery {
  constructor(
    readonly page: number,
    readonly pageSize: number,
  ) {}
}
