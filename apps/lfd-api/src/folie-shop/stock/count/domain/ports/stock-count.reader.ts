import type { StockLocationKind } from "../../../location/domain/entities/stock-location.js";
import type { CountSnapshot, CountStatus } from "../entities/count-state.js";

/** L'emplacement inventorié, nommé. */
export interface CountedLocation {
  readonly id: string;
  readonly name: string;
  readonly kind: StockLocationKind;
}

/** Un inventaire dans la liste. */
export interface CountRecord {
  readonly id: string;
  readonly reference: string;
  readonly location: CountedLocation;
  readonly scope: CountSnapshot["scope"]["kind"];
  readonly status: CountStatus;
  readonly lines: number;
  readonly countedLines: number;
  readonly openedAt: Date;
  readonly finishedAt: Date | null;
  readonly validatedAt: Date | null;
}

export interface CountDetail {
  readonly state: CountSnapshot;
  readonly location: CountedLocation;
}

/** Le port de **lecture** des inventaires, distinct du dépôt (ISP) ; il ne verrouille rien. */
export abstract class StockCountReader {
  /** Les derniers ouverts d'abord ; au plus `limit`. */
  abstract list(statuses: readonly CountStatus[], limit: number): Promise<readonly CountRecord[]>;

  abstract one(id: string): Promise<CountDetail | null>;

  /** Tous ceux qui attendent une approbation, en entier. */
  abstract pendingApproval(): Promise<readonly CountDetail[]>;
}
