import {
  DuplicateTrancheError,
  EmptyFixedTranchesError,
  EmptyWavesError,
  InvalidTrancheTimeError,
  TooManyTranchesError,
  UnknownTrancheModeError,
} from "../errors/production-tranches-errors.js";
import { type ProductionWave, sameWaves, wavesOf } from "./production-waves.js";

/**
 * `fixed` : les heures réglées ; `computed` : les heures des besoins (plan des
 * tranches, §2) ; `waves` : des tranches nommées, rangées comme les fixes sur
 * leurs heures de début (`fournil/plan-tranches-nommees.md`, N3).
 */
export const TRANCHE_MODES = ["fixed", "computed", "waves"] as const;
export type TrancheMode = (typeof TRANCHE_MODES)[number];

/** Au plus huit heures fixes : au-delà, ce ne sont plus des repères d'atelier (§4). */
export const MAX_FIXED_TRANCHES = 8;

const CLOCK_TIME = /^([01]\d|2[0-3]):[0-5]\d$/u;

/** L'état tel qu'il se pose, se lit et se journalise. */
export interface ProductionTrancheSettingsState {
  readonly mode: TrancheMode;
  /** `HH:mm`, triées, sans doublon. */
  readonly fixedTranches: readonly string[];
  /** Triées par heure de début, noms et heures uniques. */
  readonly waves: readonly ProductionWave[];
}

/**
 * **Les tranches de production** — Réglages › Production (plan
 * `documentation/fournil/le-previsionnel.md`, T1).
 *
 * Un réglage, mais qui REFUSE une écriture (forme, doublon, borne) : la règle
 * vit donc ici. Les heures fixes et les vagues sont gardées hors de leur mode
 * — y revenir retrouve les repères de l'atelier. Le tri est structurel :
 * l'état construit est toujours trié, quel que soit l'ordre de saisie.
 */
export class ProductionTrancheSettings implements ProductionTrancheSettingsState {
  private constructor(
    readonly mode: TrancheMode,
    readonly fixedTranches: readonly string[],
    readonly waves: readonly ProductionWave[],
  ) {}

  /**
   * Personne n'a rien réglé : les heures des besoins. Un mode fixe sans heure
   * n'aurait qu'une tranche, la journée, sans heure de sortie — la fournée
   * automatique n'y aurait rien à déclarer.
   */
  static defaults(): ProductionTrancheSettings {
    return new ProductionTrancheSettings("computed", [], []);
  }

  /**
   * @throws {UnknownTrancheModeError} le mode n'est pas l'un de {@link TRANCHE_MODES}.
   * @throws {InvalidTrancheTimeError} une heure n'est pas `HH:mm`.
   * @throws {DuplicateTrancheError} la même heure deux fois.
   * @throws {TooManyTranchesError} plus de {@link MAX_FIXED_TRANCHES} heures.
   * @throws {EmptyFixedTranchesError} le mode fixe sans aucune heure.
   * @throws {EmptyWavesError} le mode vagues sans aucune vague.
   * Et les refus des vagues, voir {@link wavesOf}.
   */
  static set(
    mode: string,
    fixedTranches: readonly string[],
    waves: readonly ProductionWave[],
  ): ProductionTrancheSettings {
    const settings = ProductionTrancheSettings.restore(mode, fixedTranches, waves);
    if (settings.mode === "fixed" && settings.fixedTranches.length === 0) {
      throw new EmptyFixedTranchesError();
    }
    if (settings.mode === "waves" && settings.waves.length === 0) {
      throw new EmptyWavesError();
    }
    return settings;
  }

  /**
   * Un réglage relu en base. Un mode fixe sans heure, enregistré avant que la
   * règle le refuse, se relit tel quel : l'écran le montre, et le prochain
   * enregistrement devra porter une heure.
   *
   * @throws {UnknownTrancheModeError} le mode n'est pas l'un de {@link TRANCHE_MODES}.
   * @throws {InvalidTrancheTimeError} une heure n'est pas `HH:mm`.
   */
  static restore(
    mode: string,
    fixedTranches: readonly string[],
    waves: readonly ProductionWave[],
  ): ProductionTrancheSettings {
    return new ProductionTrancheSettings(modeOf(mode), tranchesOf(fixedTranches), wavesOf(waves));
  }

  /**
   * Le mode que le rangement applique : les vagues se rangent comme les heures
   * fixes, sur leurs heures de début (N3) — aucune règle neuve.
   */
  rangingMode(): "fixed" | "computed" {
    return this.mode === "computed" ? "computed" : "fixed";
  }

  /** Les heures qui rangent les besoins : fixes, débuts de vague, ou aucune en mode calculé. */
  rangingTimes(): readonly string[] {
    switch (this.mode) {
      case "fixed":
        return this.fixedTranches;
      case "waves":
        return this.waves.map((wave) => wave.startsAt);
      case "computed":
        return [];
    }
  }

  /** Le nom de chaque heure de début, en mode vagues seulement ; vide sinon. */
  trancheLabels(): Readonly<Record<string, string>> {
    return this.mode === "waves"
      ? Object.fromEntries(this.waves.map((wave) => [wave.startsAt, wave.label]))
      : {};
  }

  equals(other: ProductionTrancheSettingsState): boolean {
    return (
      this.mode === other.mode &&
      this.fixedTranches.length === other.fixedTranches.length &&
      this.fixedTranches.every((time, index) => other.fixedTranches[index] === time) &&
      sameWaves(this.waves, other.waves)
    );
  }
}

function modeOf(raw: string): TrancheMode {
  const mode = TRANCHE_MODES.find((candidate) => candidate === raw);
  if (mode === undefined) {
    throw new UnknownTrancheModeError(raw);
  }
  return mode;
}

function tranchesOf(raw: readonly string[]): readonly string[] {
  const seen = new Set<string>();
  for (const value of raw) {
    const time = value.trim();
    if (!CLOCK_TIME.test(time)) {
      throw new InvalidTrancheTimeError(value);
    }
    if (seen.has(time)) {
      throw new DuplicateTrancheError(time);
    }
    seen.add(time);
  }
  if (seen.size > MAX_FIXED_TRANCHES) {
    throw new TooManyTranchesError(seen.size, MAX_FIXED_TRANCHES);
  }
  return [...seen].sort();
}
