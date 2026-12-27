import {
  InvalidFallbackTimeError,
  InvalidPlanArrestSettingError,
  ManualArrestWithoutCutoffError,
} from "../errors/plan-arrest-setting-errors.js";

const CLOCK_TIME = /^([01]\d|2[0-3]):[0-5]\d$/u;

/** Le secours nomme son jour : la veille de la journée servie (1), ou le jour même (0). */
export type FallbackDaysBefore = 0 | 1;

/**
 * L'arrêt de secours : `daysBefore` jours avant la journée servie (1 la veille,
 * 0 le jour même), à `time` (`HH:MM`, Paris).
 */
export interface PlanArrestFallback {
  readonly daysBefore: FallbackDaysBefore;
  readonly time: string;
}

/** Le choix : le mode manuel sans secours ne s'écrit pas. */
export type PlanArrestChoice =
  | { readonly mode: "automatic" }
  | { readonly mode: "manual"; readonly fallback: PlanArrestFallback };

/** Le réglage à plat, tel qu'une ligne le garde. */
export interface StoredPlanArrest {
  readonly mode: string;
  readonly fallbackDaysBefore: number | null;
  readonly fallbackTime: string | null;
}

/**
 * **Qui arrête le plan du fournil** (`documentation/fournil/arret-du-plan.md`) :
 * seul à l'heure limite, ou une personne, avec un arrêt de secours si elle
 * oublie. L'heure limite garde son rôle dans les deux modes.
 *
 * Deux règles : le mode manuel porte toujours son secours, et repasser en
 * automatique l'oublie ; le mode manuel ne se pose pas sans heure limite
 * générale ({@link ensureReachable}).
 */
export class PlanArrestSetting {
  private constructor(
    readonly choice: PlanArrestChoice,
    /** Depuis quand ce réglage est en vigueur ; `null` : pas encore enregistré. */
    readonly inForceSince: Date | null = null,
  ) {}

  /** Personne ne l'a réglé : le plan s'arrête tout seul. */
  static defaults(): PlanArrestSetting {
    return new PlanArrestSetting({ mode: "automatic" });
  }

  /** @throws {InvalidFallbackTimeError} l'heure du secours n'est pas `HH:MM`. */
  static of(choice: PlanArrestChoice): PlanArrestSetting {
    if (choice.mode === "automatic") {
      return PlanArrestSetting.defaults();
    }
    const { daysBefore, time } = choice.fallback;
    if (!CLOCK_TIME.test(time)) {
      throw new InvalidFallbackTimeError(time);
    }
    return new PlanArrestSetting({
      mode: "manual",
      fallback: { daysBefore, time },
    });
  }

  /** @throws {InvalidPlanArrestSettingError} la ligne n'est pas un réglage possible. */
  static restore(stored: StoredPlanArrest, inForceSince: Date): PlanArrestSetting {
    const { mode, fallbackDaysBefore: daysBefore, fallbackTime: time } = stored;
    if (mode === "automatic" && daysBefore === null && time === null) {
      return PlanArrestSetting.defaults();
    }
    if (mode === "manual" && (daysBefore === 0 || daysBefore === 1) && time !== null) {
      const { choice } = PlanArrestSetting.of({ mode, fallback: { daysBefore, time } });
      return new PlanArrestSetting(choice, inForceSince);
    }
    throw new InvalidPlanArrestSettingError();
  }

  /** Le secours du mode manuel ; `null` : le plan s'arrête tout seul. */
  get fallback(): PlanArrestFallback | null {
    return this.choice.mode === "manual" ? this.choice.fallback : null;
  }

  /**
   * Un secours qui devait sonner AVANT que le réglage soit posé ne sonne pas :
   * passer en manuel l'après-midi arrêterait sinon le plan du jour d'office.
   */
  isArmedFor(fallbackAt: Date): boolean {
    return this.inForceSince === null || this.inForceSince.getTime() <= fallbackAt.getTime();
  }

  /**
   * Sans heure limite générale, rien ne dit quand le plan attend : ni cloche,
   * ni secours.
   *
   * @throws {ManualArrestWithoutCutoffError} manuel, sans heure limite générale.
   */
  ensureReachable(generalCutoffPosed: boolean): void {
    if (this.choice.mode === "manual" && !generalCutoffPosed) {
      throw new ManualArrestWithoutCutoffError();
    }
  }

  equals(other: PlanArrestSetting): boolean {
    return (
      this.choice.mode === other.choice.mode &&
      this.fallback?.daysBefore === other.fallback?.daysBefore &&
      this.fallback?.time === other.fallback?.time
    );
  }

  toPersistence(): StoredPlanArrest {
    return {
      mode: this.choice.mode,
      fallbackDaysBefore: this.fallback?.daysBefore ?? null,
      fallbackTime: this.fallback?.time ?? null,
    };
  }
}
