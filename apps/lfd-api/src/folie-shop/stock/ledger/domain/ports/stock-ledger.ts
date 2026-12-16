import type { StockMovement, StockPostingSource } from "../stock-posting-line.js";

/**
 * Une sortie que la ligne de solde a refusée : l'article, l'emplacement, et ce
 * qui y restait de libre. `binId` : l'adresse, quand c'est elle qui ne tenait
 * pas assez de pièces.
 */
export interface StockShortage {
  readonly itemRef: string;
  readonly locationId: string;
  readonly binId?: string | undefined;
  readonly available: number;
}

/**
 * Le port d'écriture du **registre et des soldes** (`plan-stock.md`, § 5.3).
 *
 * Chaque mouvement est ajouté au registre, et la ligne de solde de son
 * adresse et celle de son emplacement bougent du même `delta`, dans l'ordre
 * reçu ; un rangement ne bouge que les adresses. Une sortie se joue sur la ligne du solde — un `UPDATE` conditionnel,
 * une ligne touchée ou un refus — jamais par une lecture suivie d'une
 * écriture : deux gestes qui se croisent ne passent pas tous les deux.
 *
 * À appeler dans une unité de travail : un refus rend la sortie refusée et
 * s'arrête là ; c'est à l'appelant de lever, ce qui annule tout ce qui a été
 * écrit avant.
 */
export abstract class StockLedger {
  /** @returns `null` si tout est écrit, sinon la première sortie refusée. */
  abstract record(
    source: StockPostingSource,
    movements: readonly StockMovement[],
    occurredAt: Date,
  ): Promise<StockShortage | null>;
}
