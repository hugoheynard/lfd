/**
 * Le port de lecture du **balayage** (`plan-stock.md`, § 5.4) : les
 * réservations `live` dont l'échéance est atteinte, les plus anciennes
 * d'abord. Le balayage les fait expirer une par une, chacune sous sa propre
 * transition conditionnelle.
 */
export abstract class DueStockReservations {
  abstract list(now: Date, limit: number): Promise<readonly string[]>;
}
