const MIN_DIGITS = 4;

/**
 * `EV-2026-0042` : le repère de l'équipe. L'année est celle de la CRÉATION, pas
 * de la soirée. Il se lit et se cherche ; aucune table ne s'y réfère.
 */
export function eventNumber(year: number, rank: number): string {
  return `EV-${String(year)}-${String(rank).padStart(MIN_DIGITS, "0")}`;
}
