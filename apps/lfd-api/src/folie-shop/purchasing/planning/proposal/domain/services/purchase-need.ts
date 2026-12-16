const DAYS_IN_WEEK = 7n;
/** La vitesse et le facteur de saison sont en millièmes. */
const MILLI_SQUARED = 1_000_000n;

/** De quoi prévoir ce qu'il faut d'un article permanent. */
export interface PermanentDemand {
  readonly perWeekMilli: number;
  /** Fabrication et transport ; `null` : pas de fournisseur connu. */
  readonly leadDays: number | null;
  readonly coverageWeeks: number;
  /** En millièmes ; 1000 : aucune saison connue. */
  readonly seasonalityMilli: number;
}

/**
 * **Ce qu'il faudra vendre d'ici la fin de la couverture** (`plan-stock.md`,
 * § 10.3) : `vitesse × (délai fournisseur + transport + couverture voulue)`,
 * corrigé de la saison, arrondi une seule fois, à la pièce du dessus. Sans
 * délai connu, la couverture seule : la proposition le dit.
 */
export function forecastDemand(demand: PermanentDemand): number {
  const days = BigInt(demand.leadDays ?? 0) + BigInt(demand.coverageWeeks) * DAYS_IN_WEEK;
  const numerator = BigInt(demand.perWeekMilli) * days * BigInt(demand.seasonalityMilli);
  const denominator = DAYS_IN_WEEK * MILLI_SQUARED;
  return Number((numerator + denominator - 1n) / denominator);
}

/** Les semaines que cette demande traverse, au moins une. */
export function horizonWeeks(leadDays: number | null, coverageWeeks: number): number {
  return Math.max(1, Math.ceil((leadDays ?? 0) / Number(DAYS_IN_WEEK)) + coverageWeeks);
}
