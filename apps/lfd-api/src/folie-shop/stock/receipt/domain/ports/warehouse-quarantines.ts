import type { StockPlace } from "../../../ledger/domain/stock-posting-line.js";

/** Une quarantaine en service, et l'adresse avec laquelle elle est née. */
export interface Quarantine {
  readonly name: string;
  readonly place: StockPlace;
}

/** Les quarantaines en service d'un entrepôt : où entre l'abîmé d'une réception (§ 5.6). */
export abstract class WarehouseQuarantines {
  abstract activeOf(warehouseId: string): Promise<readonly Quarantine[]>;
}
