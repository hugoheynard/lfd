import {
  DuplicateWaveLabelError,
  DuplicateWaveStartError,
  InvalidWaveLabelError,
  InvalidWaveStartError,
  TooManyWavesError,
} from "../errors/production-tranches-errors.js";

/** Au plus huit vagues, comme les heures fixes : au-delà, ce ne sont plus des repères d'atelier. */
export const MAX_WAVES = 8;

/** Un nom de vague tient dans une en-tête de colonne. */
export const MAX_WAVE_LABEL_LENGTH = 30;

const CLOCK_TIME = /^([01]\d|2[0-3]):[0-5]\d$/u;

/**
 * **Une vague** — une tranche NOMMÉE (« Matin ») et son heure de début (plan
 * `documentation/fournil/plan-tranches-nommees.md`, N2). L'heure range les
 * besoins comme une heure fixe ; le nom est ce que l'atelier lit.
 */
export interface ProductionWave {
  readonly label: string;
  /** `HH:mm`. */
  readonly startsAt: string;
}

/**
 * Juge une liste de vagues saisie ou relue : nom de 1 à
 * {@link MAX_WAVE_LABEL_LENGTH} caractères, heure `HH:mm`, noms et heures
 * uniques, au plus {@link MAX_WAVES}. Rendue triée par heure de début, quel
 * que soit l'ordre de saisie.
 *
 * @throws {InvalidWaveLabelError} un nom vide ou trop long.
 * @throws {InvalidWaveStartError} une heure qui n'est pas `HH:mm`.
 * @throws {DuplicateWaveLabelError} le même nom deux fois (casse ignorée).
 * @throws {DuplicateWaveStartError} la même heure deux fois.
 * @throws {TooManyWavesError} plus de {@link MAX_WAVES} vagues.
 */
export function wavesOf(raw: readonly ProductionWave[]): readonly ProductionWave[] {
  const labels = new Set<string>();
  const starts = new Set<string>();
  const waves = raw.map((candidate) => {
    const wave = waveOf(candidate);
    const key = wave.label.toLocaleLowerCase("fr");
    if (labels.has(key)) {
      throw new DuplicateWaveLabelError(wave.label);
    }
    if (starts.has(wave.startsAt)) {
      throw new DuplicateWaveStartError(wave.startsAt);
    }
    labels.add(key);
    starts.add(wave.startsAt);
    return wave;
  });
  if (waves.length > MAX_WAVES) {
    throw new TooManyWavesError(waves.length, MAX_WAVES);
  }
  return [...waves].sort((a, b) => a.startsAt.localeCompare(b.startsAt));
}

/** Deux listes de vagues déjà jugées (donc triées) sont-elles les mêmes ? */
export function sameWaves(a: readonly ProductionWave[], b: readonly ProductionWave[]): boolean {
  return (
    a.length === b.length &&
    a.every((wave, index) => {
      const other = b[index];
      return other !== undefined && other.label === wave.label && other.startsAt === wave.startsAt;
    })
  );
}

function waveOf(raw: ProductionWave): ProductionWave {
  const label = raw.label.trim();
  if (label === "" || label.length > MAX_WAVE_LABEL_LENGTH) {
    throw new InvalidWaveLabelError(label, MAX_WAVE_LABEL_LENGTH);
  }
  const startsAt = raw.startsAt.trim();
  if (!CLOCK_TIME.test(startsAt)) {
    throw new InvalidWaveStartError(label, raw.startsAt);
  }
  return { label, startsAt };
}
