import type {
  StockBinSnapshot,
  StockLocationKind,
  StockStatus,
} from "../entities/stock-location.js";

/** Un emplacement tel que l'écran d'administration le lit. */
export interface StockLocationView {
  readonly id: string;
  readonly kind: StockLocationKind;
  readonly name: string;
  readonly hostedInId: string | null;
  readonly status: StockStatus;
  /** Ses adresses, par code ; vide pour un en-ligne, qui range sur celles de son entrepôt. */
  readonly bins: readonly StockBinSnapshot[];
}

/** Le port de **lecture** des emplacements, distinct du dépôt (ISP). */
export abstract class StockLocationReader {
  /** Les emplacements d'un statut, par type puis par nom. */
  abstract list(status: StockStatus): Promise<readonly StockLocationView[]>;

  abstract one(id: string): Promise<StockLocationView | null>;
}
