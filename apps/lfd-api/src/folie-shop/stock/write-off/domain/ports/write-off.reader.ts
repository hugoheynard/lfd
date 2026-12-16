import type { StockLocationKind } from "../../../location/domain/entities/stock-location.js";
import type { WriteOffSnapshot, WriteOffStatus } from "../entities/write-off.js";

/** Une perte telle que l'écran la lit, son emplacement nommé ; aucune valeur. */
export interface WriteOffDetail extends Omit<WriteOffSnapshot, "locationId"> {
  readonly location: {
    readonly id: string;
    readonly name: string;
    readonly kind: StockLocationKind;
  };
}

/** Le port de **lecture** des pertes. */
export abstract class WriteOffReader {
  /** Les dernières déclarées d'abord ; au plus `limit`. */
  abstract list(
    statuses: readonly WriteOffStatus[],
    limit: number,
  ): Promise<readonly WriteOffDetail[]>;

  abstract one(id: string): Promise<WriteOffDetail | null>;
}
