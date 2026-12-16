/** Où en est un article d'une saison, en pièces. */
export interface SeasonPosition {
  /** Sa part de la quantité visée. */
  readonly planned: number;
  /** Présentes et pas promises, hors quarantaine et transit. */
  readonly available: number;
  /** Commandées ou en route. */
  readonly incoming: number;
  /** Vendues depuis le début de la vente. */
  readonly sold: number;
}

/**
 * **Ce qu'il reste à acheter d'un article** (`plan-stock.md`, § 10.3 bis) : le
 * plan, moins ce qu'on a, ce qui vient et ce qui est déjà vendu. Jamais négatif.
 */
export function seasonNeed({ planned, available, incoming, sold }: SeasonPosition): number {
  return Math.max(0, planned - available - incoming - sold);
}
