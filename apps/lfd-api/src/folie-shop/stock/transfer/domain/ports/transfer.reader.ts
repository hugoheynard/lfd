import type { StockLocationKind } from "../../../location/domain/entities/stock-location.js";
import type { TransferSnapshot, TransferStatus } from "../entities/transfer-state.js";

/** Un bout du trajet, nommé. */
export interface TransferEnd {
  readonly id: string;
  readonly name: string;
  readonly kind: StockLocationKind;
}

/** Un transfert dans la liste. */
export interface TransferRecord {
  readonly id: string;
  readonly reference: string;
  readonly origin: TransferEnd;
  readonly destination: TransferEnd;
  readonly status: TransferStatus;
  readonly expectedArrivalOn: string | null;
  readonly pieces: number;
  readonly draftedAt: Date;
  readonly shippedAt: Date | null;
  readonly receivedAt: Date | null;
}

/** Un transfert en entier, et ses deux bouts. */
export interface TransferDetail {
  readonly state: TransferSnapshot;
  readonly origin: TransferEnd;
  readonly destination: TransferEnd;
}

/** Le port de **lecture** des transferts, distinct du dépôt (ISP) ; il ne verrouille rien. */
export abstract class TransferReader {
  /** L'arrivée prévue la plus proche d'abord. */
  abstract list(statuses: readonly TransferStatus[]): Promise<readonly TransferRecord[]>;

  abstract one(id: string): Promise<TransferDetail | null>;
}
