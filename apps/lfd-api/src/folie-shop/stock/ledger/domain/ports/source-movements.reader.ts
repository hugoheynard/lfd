import type { StockMovementReason } from "../movement-reasons.js";
import type { StockPostingSource } from "../stock-posting-line.js";

/** Ce qu'un geste a écrit au registre pour un article à une adresse, valeur comprise. */
export interface SourceMovement {
  readonly locationId: string;
  readonly binId: string;
  readonly itemRef: string;
  readonly reason: StockMovementReason;
  readonly delta: number;
  /** Signée comme `delta`. */
  readonly valueMillicents: bigint;
}

/** Le port de lecture de ce qu'un geste a réellement valu : le registre fait foi, pas un recalcul. */
export abstract class SourceMovementsReader {
  abstract of(source: StockPostingSource): Promise<readonly SourceMovement[]>;
}
