import type { StockReservation } from "../entities/stock-reservation.js";
import type { AllocationKey } from "./stock-reservation.repository.js";

/** Une ligne de solde à l'emplacement, où une réservation peut peser. */
export type StockReservationKey = AllocationKey;

/** Le physique et le réservé d'une ligne de solde. */
export interface ReservedBalance extends StockReservationKey {
  readonly onHand: number;
  readonly reserved: number;
}

/** Une ligne de solde verrouillée, avec les réservations `live` verrouillées elles aussi. */
export interface LockedBalance extends ReservedBalance {
  readonly reservations: readonly StockReservation[];
}

/**
 * **Ce qui est promis à une ligne de solde, et à qui** (`plan-stock.md`,
 * § 5.3) : pour un constat, qui peut laisser moins de pièces que de
 * promesses. Distinct du dépôt des réservations (ISP), qui va par détenteur.
 */
export abstract class ReservedStock {
  /**
   * Verrouille ces lignes jusqu'à la fin de l'unité de travail : plus aucune
   * pose ni relâche n'y passe. Ligne par ligne dans l'ordre des SKU, et pour
   * chacune ses réservations avant son solde : c'est l'ordre dans lequel une
   * relâche, une pose et le balayage les prennent. Une ligne absente n'a ni
   * pièce ni promesse, et n'est pas rendue.
   */
  abstract lock(keys: readonly StockReservationKey[]): Promise<readonly LockedBalance[]>;

  /** Les réservations `live` de ces lignes, échues comprises, sans rien verrouiller. */
  abstract liveAt(keys: readonly StockReservationKey[]): Promise<readonly StockReservation[]>;
}
