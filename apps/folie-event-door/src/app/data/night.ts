import type { KeptPassage } from './kept';

const MINUTE_MS = 60_000;
const QUARTER_MS = 15 * MINUTE_MS;
/** Le rythme se mesure sur cinq minutes : une seule minute sauterait à chaque groupe. */
const PACE_MINUTES = 5;
const PACE_MS = PACE_MINUTES * MINUTE_MS;

/** Le bilan d'une porte, à la fin. Des nombres et des heures : aucun nom, aucun billet. */
export interface NightRecap {
  readonly door: string;
  readonly entries: number;
  /** Le rythme le plus fort, et la fin des cinq minutes où il a eu lieu ; `null` : personne. */
  readonly peak: { readonly perMinute: number; readonly at: number } | null;
  readonly refusals: number;
  /** De la première entrée à la dernière, sans trou. */
  readonly quarters: readonly { readonly at: number; readonly entries: number }[];
}

type Passed = Pick<KeptPassage, 'kind' | 'deviceAt'>;

/** Les heures des entrées, avec ou sans billet, de la première à la dernière. */
export function entryTimes(passages: readonly Passed[]): readonly number[] {
  return passages
    .filter(({ kind }) => kind !== 'exit')
    .map(({ deviceAt }) => Date.parse(deviceAt))
    .sort((a, b) => a - b);
}

/** Les entrées par minute, sur les cinq dernières ; arrondi, mais jamais zéro s'il en passe. */
export function paceAt(times: readonly number[], now: number): number {
  return perMinute(times.filter((at) => at > now - PACE_MS && at <= now).length);
}

/** Les entrées de chacune des dernières minutes, la plus récente à la fin. */
export function paceTrace(times: readonly number[], now: number, minutes: number): number[] {
  const trace = Array.from({ length: minutes }, () => 0);
  for (const at of times) {
    const ago = Math.floor((now - at) / MINUTE_MS);
    if (ago >= 0 && ago < minutes) {
      trace[minutes - 1 - ago] = (trace[minutes - 1 - ago] ?? 0) + 1;
    }
  }
  return trace;
}

export function nightRecap(
  door: string,
  passages: readonly Passed[],
  refusals: number,
): NightRecap {
  const times = entryTimes(passages);
  return {
    door,
    entries: times.length,
    peak: peakOf(times),
    refusals,
    quarters: quartersOf(times),
  };
}

function peakOf(times: readonly number[]): NightRecap['peak'] {
  let from = 0;
  let most = 0;
  let peakAt = 0;
  times.forEach((at, index) => {
    while ((times[from] ?? at) <= at - PACE_MS) {
      from += 1;
    }
    const count = index - from + 1;
    if (count > most) {
      most = count;
      peakAt = at;
    }
  });
  return most === 0 ? null : { perMinute: perMinute(most), at: peakAt };
}

function quartersOf(times: readonly number[]): NightRecap['quarters'] {
  const counts = new Map<number, number>();
  for (const at of times) {
    const quarter = Math.floor(at / QUARTER_MS);
    counts.set(quarter, (counts.get(quarter) ?? 0) + 1);
  }
  const first = Math.min(...counts.keys());
  const last = Math.max(...counts.keys());
  return counts.size === 0
    ? []
    : Array.from({ length: last - first + 1 }, (_, index) => ({
        at: (first + index) * QUARTER_MS,
        entries: counts.get(first + index) ?? 0,
      }));
}

function perMinute(count: number): number {
  return count === 0 ? 0 : Math.max(1, Math.round(count / PACE_MINUTES));
}
