import { isoWeekOf } from "../../../shared/domain/iso-week.js";

export const NEUTRAL_MILLI = 1_000;
const LONG_YEAR_WEEK = 53;
/** Un an d'histoire : la catégorie vendait déjà il y a 52 semaines finies. */
const YEAR_WEEKS = 52;

/** L'histoire d'une catégorie : ses ventes par semaine, et la première où elle était en rayon. */
export interface CategoryHistory {
  readonly soldByMonday: ReadonlyMap<string, number>;
  /** `null` : jamais en rayon sur la période lue. */
  readonly firstOnSale: string | null;
}

/**
 * **L'indice de saisonnalité d'une catégorie** (`plan-stock.md`, § 10.3 bis) :
 * ce que vaut chaque semaine de l'année par rapport à la moyenne, appris dès
 * qu'un an est connu. Avant, il vaut 1 partout, et `learned` le dit.
 */
export class SeasonalIndex {
  private constructor(
    /** Les pièces vendues une semaine moyenne ; zéro : rien n'est appris. */
    private readonly mean: number,
    /** Par numéro de semaine ISO, les pièces vendues cette semaine-là. */
    private readonly byWeek: ReadonlyMap<number, number>,
  ) {}

  /** @param mondays les semaines lues, finies, de la plus ancienne à la plus récente. */
  static learn(
    { soldByMonday, firstOnSale }: CategoryHistory,
    mondays: readonly string[],
  ): SeasonalIndex {
    const yearAgo = mondays.at(-YEAR_WEEKS);
    const total = mondays.reduce((sum, monday) => sum + (soldByMonday.get(monday) ?? 0), 0);
    if (yearAgo === undefined || firstOnSale === null || firstOnSale > yearAgo || total <= 0) {
      return new SeasonalIndex(0, new Map());
    }
    const weeks = new Map<number, readonly number[]>();
    for (const monday of mondays) {
      const { week } = isoWeekOf(monday);
      weeks.set(week, [...(weeks.get(week) ?? []), soldByMonday.get(monday) ?? 0]);
    }
    return new SeasonalIndex(
      total / mondays.length,
      new Map(
        [...weeks].map(([week, sold]) => [
          week,
          sold.reduce((sum, pieces) => sum + pieces, 0) / sold.length,
        ]),
      ),
    );
  }

  get learned(): boolean {
    return this.mean > 0;
  }

  /** L'indice d'une semaine, en millièmes. */
  at(monday: string): number {
    return this.learned
      ? Math.round((this.soldIn(monday) * NEUTRAL_MILLI) / this.mean)
      : NEUTRAL_MILLI;
  }

  /**
   * Le facteur qui amène une vitesse mesurée sur `observed` aux semaines
   * `coming` : le rapport des deux moyennes, en millièmes, arrondi une seule
   * fois. Multiplier par l'indice des semaines à venir seul compterait deux
   * fois la saison où la vitesse a été mesurée.
   */
  factor(observed: readonly string[], coming: readonly string[]): number {
    const then = this.sumOver(observed);
    if (!this.learned || observed.length === 0 || coming.length === 0 || then === 0) {
      return NEUTRAL_MILLI;
    }
    const next = this.sumOver(coming);
    return Math.round((next * observed.length * NEUTRAL_MILLI) / (then * coming.length));
  }

  private sumOver(mondays: readonly string[]): number {
    return mondays.reduce((sum, monday) => sum + this.soldIn(monday), 0);
  }

  /** Une année longue a une semaine 53 : si on ne l'a pas vue, elle ressemble à la 52. */
  private soldIn(monday: string): number {
    const { week } = isoWeekOf(monday);
    return (
      this.byWeek.get(week) ??
      (week === LONG_YEAR_WEEK ? this.byWeek.get(week - 1) : undefined) ??
      this.mean
    );
  }
}
