/** Une semaine de ventes, telle que le stock la publie. */
export interface ObservedWeek {
  readonly monday: string;
  readonly sold: number;
  readonly stockedOut: boolean;
}

export const VELOCITY_WINDOWS = [4, 12, 52] as const;
export type VelocityWindow = (typeof VELOCITY_WINDOWS)[number];

/** La fenêtre de référence : un trimestre lisse un bon samedi sans remonter à l'an dernier. */
const REFERENCE_WINDOW = 12;
const LONGEST_WINDOW = 52;
/** En dessous d'un mois observé sur le trimestre, on regarde l'année. */
const REFERENCE_WEEKS_MIN = 4;
const MILLI = 1_000;

/** La vitesse de vente d'un article à un point de vente. */
export interface Velocity {
  readonly window: VelocityWindow;
  /** Les semaines observées : celles de la fenêtre, sans les ruptures. */
  readonly weeks: number;
  /** Vendues pendant ces semaines-là. */
  readonly pieces: number;
  /** Millièmes de pièce par semaine ; `null` : aucune semaine observée, donc aucun chiffre. */
  readonly perWeekMilli: number | null;
}

/** À quel point on peut s'y fier, d'après le nombre de semaines observées. */
export interface Reliability {
  readonly level: "none" | "weak" | "fair" | "good";
  readonly weeks: number;
  readonly note: string;
}

/**
 * **La vitesse sur les `window` dernières semaines** (`plan-stock.md`,
 * § 10.3). Une semaine de rupture sort des deux côtés : ni ses ventes, ni elle.
 *
 * @param weeks de la plus ancienne à la plus récente, finies.
 */
export function velocityOver(weeks: readonly ObservedWeek[], window: VelocityWindow): Velocity {
  const observed = weeks.slice(-window).filter(({ stockedOut }) => !stockedOut);
  const pieces = observed.reduce((sum, { sold }) => sum + sold, 0);
  return {
    ...{ window, pieces, weeks: observed.length },
    perWeekMilli: observed.length === 0 ? null : Math.round((pieces * MILLI) / observed.length),
  };
}

/** La vitesse dont les prévisions se servent : le trimestre, ou l'année quand il a trop peu de semaines. */
export function referenceVelocity(weeks: readonly ObservedWeek[]): Velocity {
  const quarter = velocityOver(weeks, REFERENCE_WINDOW);
  return quarter.weeks >= REFERENCE_WEEKS_MIN ? quarter : velocityOver(weeks, LONGEST_WINDOW);
}

/** Combien de semaines tient ce disponible, en dixièmes ; `null` : rien ne se vend, ou on ne le sait pas. */
export function coverageTenths(available: number, perWeekMilli: number | null): number | null {
  const TENTHS = 10;
  return perWeekMilli === null || perWeekMilli === 0
    ? null
    : Math.floor((available * MILLI * TENTHS) / perWeekMilli);
}

/**
 * La vitesse de la société : la somme de celles des points de vente qu'on a pu
 * observer. `null` : aucun.
 */
export function companyVelocity(velocities: readonly Velocity[]): number | null {
  const known = velocities.flatMap(({ perWeekMilli }) =>
    perWeekMilli === null ? [] : [perWeekMilli],
  );
  return known.length === 0 ? null : known.reduce((sum, value) => sum + value, 0);
}

/** @param weeks les semaines observées du point de vente qui en a le plus. */
export function reliabilityOf(weeks: number): Reliability {
  if (weeks === 0) {
    return { level: "none", weeks, note: "Aucune semaine de ventes : pas de prévision." };
  }
  if (weeks < REFERENCE_WEEKS_MIN) {
    const unit = weeks === 1 ? "semaine" : "semaines";
    return { level: "weak", weeks, note: `${String(weeks)} ${unit} de ventes seulement.` };
  }
  const level = weeks < REFERENCE_WINDOW ? "fair" : "good";
  return { level, weeks, note: `${String(weeks)} semaines de ventes.` };
}
