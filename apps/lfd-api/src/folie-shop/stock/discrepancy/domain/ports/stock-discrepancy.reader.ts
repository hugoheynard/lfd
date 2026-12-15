/** Un écart ouvert, tel que l'écran le montre. */
export interface OpenDiscrepancy {
  readonly id: string;
  readonly locationId: string;
  readonly locationName: string;
  readonly sku: string;
  readonly pieces: number;
  readonly openedAt: Date;
  readonly origins: readonly {
    readonly shopSalesId: string;
    /** Le jour de Paris des ventes. */
    readonly soldOn: string;
    readonly pieces: number;
  }[];
}

/** Le port de **lecture** des écarts ouverts. */
export abstract class StockDiscrepancyReader {
  /** Par emplacement, puis par SKU. */
  abstract open(): Promise<readonly OpenDiscrepancy[]>;
}
